/** Jupiter perps: API marks, decoded JLP accounts, unsigned owner-specific builds. */
import accountIdl from './jupiter-accounts.json' with { type: 'json' };
import {
  mainnetConnection,
  assertUnsigned,
  prepareUnsigned,
  walletKey,
  slippage,
  triggers,
  type OpenInput,
  type CloseInput,
  type TriggerInput,
} from './shared.js';
import { decompileTrade } from '../../trade/pipeline.js';
import { BorshAccountsCoder, type Idl, type BN } from '@anchor-lang/core';
import { PublicKey, VersionedTransaction } from '@solana/web3.js';
import { toMicroUsd, fromMicroUsd, impactRatio } from './jupiter-units.js';
import { simulateCosigned, type CosignedCandidate } from './cosigned-orders.js';
/** Programs a Jupiter `/v2` order transaction may invoke; anything else fails closed. */
const JUPITER_PROGRAMS = new Set([
  'PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu',
  'ComputeBudget111111111111111111111111111111',
  '11111111111111111111111111111111',
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',
  // Closes and TP/SL carry a signed oracle price: Ed25519 verification plus Jupiter's Doves oracle.
  'Ed25519SigVerify111111111111111111111111111',
  'DoVEsk76QybCEHQGzkvYPWLQu9gzNoZZZt3TPiL597e',
]);
export const id = 'jupperps',
  label = 'Jupiter Perps';
export const PROGRAM = new PublicKey('PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu');
const POOL = '5BUwFW4nRbftYTDMbgxykoFWqWHPzahFSNAaaaJtVKsq';
const ASSETS: Record<string, { mint: string; custody: string }> = {
  SOL: {
    mint: 'So11111111111111111111111111111111111111112',
    custody: '7xS2gz2bTp3fwCC7knJvUWTEU9Tycczu6VhJYKgi1wdz',
  },
  ETH: {
    mint: '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs',
    custody: 'AQCGyheWPLeo6Qp9WpYS9m3Qj479t7R636N9ey1rEjEn',
  },
  BTC: {
    mint: '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh',
    custody: '5Pv3gM9JrFFH883SWAhvJC9RPYmo8UNxuFtv5bMMALkm',
  },
};
const USDC_CUSTODY = 'G18jKKXQwBbrHeiK3C9MRXhkHsLHf7XgCSisykV46EZa';
const coder = new BorshAccountsCoder(accountIdl as Idl);
const API = 'https://perps-api.jup.ag/v2',
  bi = (v: BN | bigint) => BigInt(v.toString()),
  num = (v: BN | bigint) => Number(v.toString()),
  ceil = (a: bigint, b: bigint) => (a + b - 1n) / b;

// Read-only subset of the IDL fields used below. Anchor validates account discriminators.
type CustodyAccount = {
  mint: PublicKey;
  pool: PublicKey;
  decimals: number;
  debt: BN;
  borrowLendInterestsAccured: BN;
  assets: { owned: BN; locked: BN };
  fundingRateState: { hourlyFundingDbps: BN };
  jumpRateState: { targetUtilizationRate: BN; targetRateBps: BN; minRateBps: BN; maxRateBps: BN };
  pricing: { maxLeverage: BN; tradeImpactFeeScalar: BN };
  permissions: { allowIncreasePosition: boolean };
  maxPositionSizeUsd: BN;
  increasePositionBps: BN;
  decreasePositionBps: BN;
  priceImpactBuffer: {
    feeFactor: BN;
    lastUpdated: BN;
    openInterest: BN[];
    deltaImbalanceThresholdDecimal: BN;
    exponent: number;
    maxFeeBps: BN;
  };
};
type PoolAccount = { aumUsd: BN };
type ChainState = { pool: PoolAccount; custodies: Record<string, CustodyAccount>; slot: number };

let snapshot: { at: number; promise: Promise<ChainState> } | undefined;
async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`${API}/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(20000),
  });
  const j = (await r.json()) as { code?: string; message?: string };
  if (!r.ok) {
    if (j.code === 'insufficient_funds')
      throw new Error('Setup required: JUPPERPS_AUTHORITY (fund wallet with SOL and USDC)');
    throw new Error(
      `Jupiter Perps: HTTP ${r.status} ${j.code || ''}: ${j.message || 'request failed'}`,
    );
  }
  return j as T;
}
async function state() {
  if (snapshot && Date.now() - snapshot.at < 15000) return snapshot.promise;
  const entry = {
    at: Date.now(),
    promise: Promise.resolve(undefined) as unknown as Promise<ChainState>,
  };
  entry.promise = (async () => {
    const c = await mainnetConnection('JUPPERPS_RPC');
    const keys = [POOL, ...Object.values(ASSETS).map((a) => a.custody), USDC_CUSTODY];
    const r = await c.getMultipleAccountsInfoAndContext(keys.map((k) => new PublicKey(k)));
    const decoded = r.value.map((a, i) => {
      if (!a || !a.owner.equals(PROGRAM))
        throw new Error('missing or invalid Jupiter Perps on-chain account');
      return coder.decode(i === 0 ? 'pool' : 'custody', a.data);
    });
    const usdc = decoded.at(-1) as CustodyAccount;
    if (
      usdc.pool.toBase58() !== POOL ||
      usdc.mint.toBase58() !== 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' ||
      usdc.decimals !== 6
    )
      throw new Error('invalid Jupiter USDC collateral custody');
    return {
      pool: decoded[0] as PoolAccount,
      custodies: Object.fromEntries(
        keys.slice(1).map((k, i) => [k, decoded[i + 1] as CustodyAccount]),
      ),
      slot: r.context.slot,
    };
  })().catch((e) => {
    if (snapshot === entry) snapshot = undefined;
    throw e;
  });
  snapshot = entry;
  return entry.promise;
}
/** Integer reference math from the repository linked by Jupiter's perps docs. */
export function hourlyBorrowRate(c: CustodyAccount) {
  const net = bi(c.debt) - bi(c.borrowLendInterestsAccured),
    debt = ceil(net > 0n ? net : 0n, 1000000000n);
  const owned = bi(c.assets.owned) + debt,
    locked = bi(c.assets.locked) + debt,
    R = 1000000000n;
  if (bi(c.fundingRateState.hourlyFundingDbps) > 0n)
    return (
      Number(
        owned > 0n && locked > 0n
          ? ceil(locked * ((bi(c.fundingRateState.hourlyFundingDbps) * R) / 100000n), owned)
          : 0n,
      ) / 1e9
    );
  const j = c.jumpRateState,
    u = owned > 0n ? (locked * R) / owned : 0n,
    t = bi(j.targetUtilizationRate);
  if (t <= 0n || t >= R) throw new Error('unsupported Jupiter borrow utilization target');
  const bps =
    u <= t
      ? ceil((bi(j.targetRateBps) - bi(j.minRateBps)) * u, t) + bi(j.minRateBps)
      : ceil((bi(j.maxRateBps) - bi(j.targetRateBps)) * (u - t), R - t) + bi(j.targetRateBps);
  return Number((bps * R) / 10000n / 8760n) / 1e9;
}
export function positionFees(
  c: CustodyAccount,
  amount: bigint,
  now = Math.floor(Date.now() / 1000),
) {
  const base = bi(c.increasePositionBps),
    scalar = bi(c.pricing.tradeImpactFeeScalar),
    p = c.priceImpactBuffer;
  let bps = base + (scalar === 0n ? 0n : ceil(amount * 10000n, scalar));
  if (bi(p.feeFactor) > 0n) {
    let imbalance = amount,
      last = num(p.lastUpdated);
    if (last > 0 && now - last < 60) {
      const values = p.openInterest.map(bi),
        idx = now % 60,
        prev = last % 60;
      values[idx] = idx === prev ? values[idx]! + amount : amount;
      if (idx > prev) values.fill(0n, prev + 1, idx);
      else if (idx < prev) {
        values.fill(0n, prev + 1);
        values.fill(0n, 0, idx);
      }
      imbalance = values.reduce((a, b) => a + b, 0n);
    }
    if (imbalance < 0n) imbalance = -imbalance;
    const threshold = bi(p.deltaImbalanceThresholdDecimal);
    if (imbalance > threshold) {
      if (threshold <= 0n) throw new Error('invalid Jupiter impact threshold');
      const ratio = impactRatio(imbalance, threshold, p.exponent, bi(p.maxFeeBps) * bi(p.feeFactor));
      bps += ceil(ratio, bi(p.feeFactor));
      if (bps > bi(p.maxFeeBps)) bps = bi(p.maxFeeBps);
    }
  }
  const total = ceil(amount * bps, 10000n),
    baseFee = (amount * base) / 10000n;
  return { fee: Number(total) / 1e6, impactFee: Number(total - baseFee) / 1e6 };
}
export async function perpMarkets() {
  const [s, prices] = await Promise.all([
    state(),
    Promise.all(
      Object.values(ASSETS).map((a) => api<{ price: string }>(`market-stats?mint=${a.mint}`)),
    ),
  ]);
  return Object.entries(ASSETS).map(([market, a], i) => {
    const c = s.custodies[a.custody]!;
    if (c.mint.toBase58() !== a.mint || c.pool.toBase58() !== POOL)
      throw new Error('Jupiter custody mint/pool mismatch');
    const markPrice = Number(prices[i]!.price);
    if (!Number.isFinite(markPrice) || !(markPrice > 0))
      throw new Error('Jupiter mark price unavailable');
    return {
      market,
      mint: a.mint,
      custody: a.custody,
      markPrice,
      borrowRateHourly: hourlyBorrowRate(c),
      shortBorrowRateHourly: hourlyBorrowRate(s.custodies[USDC_CUSTODY]!),
      poolLiquidityUsd: num(s.pool.aumUsd) / 1e6,
      availableTokens: Math.max(0, num(c.assets.owned) - num(c.assets.locked)) / 10 ** c.decimals,
      maxLeverage: num(c.pricing.maxLeverage) / 10000,
      slot: s.slot,
      observedAt: new Date().toISOString(),
    };
  });
}
export const markets = perpMarkets;
/** Same on-chain fee math as T1, frozen at observation time for historical replay. */
export async function backtestFees(market: string, notionalUsd: number) {
  const m = (await perpMarkets()).find((m) => m.market === market);
  if (!m) throw new Error(`invalid Jupiter Perps market: ${market}`);
  const s = await state(),
    c = s.custodies[m.custody]!,
    amount = BigInt(Math.floor(notionalUsd * 1e6));
  return {
    entryRate: positionFees(c, amount).fee / notionalUsd,
    exitRate:
      positionFees({ ...c, increasePositionBps: c.decreasePositionBps }, amount).fee / notionalUsd,
    slot: s.slot,
    observedAt: new Date().toISOString(),
  };
}
export async function perpQuote({ market, side, usd, leverage }: OpenInput) {
  market = String(market || '')
    .toUpperCase()
    .replace(/-PERP$/, '');
  usd = Number(usd);
  leverage = Number(leverage);
  if (!['long', 'short'].includes(side)) throw new Error('side must be long or short');
  if (
    !Number.isFinite(usd) ||
    usd < 0.000001 ||
    !Number.isFinite(leverage) ||
    leverage < 1 ||
    !Number.isSafeInteger(Math.floor(usd * leverage * 1e6))
  )
    throw new Error('invalid size or leverage');
  const m = (await perpMarkets()).find((m) => m.market === market);
  if (!m) throw new Error(`unknown Jupiter Perps market: ${market}`);
  if (leverage > m.maxLeverage)
    throw new Error(`leverage exceeds Jupiter maximum ${m.maxLeverage}`);
  const s = await state(),
    c = s.custodies[m.custody]!,
    collateral = side === 'long' ? c : s.custodies[USDC_CUSTODY]!,
    notionalUsd = usd * leverage;
  if (!c.permissions.allowIncreasePosition || !collateral.permissions.allowIncreasePosition)
    throw new Error('Jupiter increases are disabled');
  if (notionalUsd > num(c.maxPositionSizeUsd) / 1e6)
    throw new Error('size exceeds Jupiter position maximum');
  const available =
    side === 'long'
      ? m.availableTokens * m.markPrice
      : Math.max(0, num(collateral.assets.owned) - num(collateral.assets.locked)) / 1e6;
  if (notionalUsd > available) throw new Error('insufficient Jupiter pool liquidity');
  const fees = positionFees(c, BigInt(Math.floor(notionalUsd * 1e6)));
  const closeFees = positionFees(
    { ...c, increasePositionBps: c.decreasePositionBps },
    BigInt(Math.floor(notionalUsd * 1e6)),
  );
  const required = notionalUsd / m.maxLeverage + closeFees.fee;
  const liquidationPrice = Math.max(
    0,
    m.markPrice * (1 + ((side === 'long' ? 1 : -1) * (required - (usd - fees.fee))) / notionalUsd),
  );
  if (fees.fee >= usd) throw new Error('fees consume collateral');
  if (required >= usd - fees.fee)
    throw new Error('leverage leaves insufficient maintenance margin after fees');
  return {
    liquidationPrice,
    liquidationBasis:
      'Hypothetical new position at current oracle price, requested USDC budget after entry fees, current max leverage and estimated close fees; excludes collateral swap, existing position and future borrow fees. Owner build returns API liquidationPriceUsd.',
    venue: id,
    cluster: 'mainnet-beta',
    market,
    side,
    collateralUsd: usd,
    leverage,
    notionalUsd,
    entryPrice: m.markPrice,
    markPrice: m.markPrice,
    baseUnits: notionalUsd / m.markPrice,
    ...fees,
    priceImpactPct: (fees.impactFee / notionalUsd) * 100,
    liquidity: m.poolLiquidityUsd,
    liquidityUnit: 'USD JLP AUM',
    borrowRateHourly: side === 'long' ? m.borrowRateHourly : m.shortBorrowRateHourly,
    slot: m.slot,
    platformFee: { bps: 0, display: '0% fee' },
    quoteBasis:
      'indicative oracle-price quote with current on-chain position/impact fees; excludes collateral swap, rent and network fees; unsigned API build re-simulates for funded owner',
  };
}
export const available = () => true;
export async function info() {
  const rows = await perpMarkets();
  return {
    cluster: 'mainnet-beta',
    marketCount: rows.length,
    signing: 'external',
    mode: 'indicative quotes / unsigned API builds',
  };
}
export async function swap() {
  throw new Error('jupperps: the desk never signs or submits');
}

export async function price(market: string) {
  return (await marketOf(market)).markPrice;
}
async function marketOf(market: string) {
  const row = (await perpMarkets()).find(
    (m) => m.market === market.toUpperCase().replace(/-PERP$/, ''),
  );
  if (!row) throw new Error('unknown Jupiter Perps market');
  return row;
}
export async function funding(market: string) {
  const m = await marketOf(market);
  return {
    market: m.market,
    kind: 'borrow' as const,
    longRateHourly: m.borrowRateHourly,
    shortRateHourly: m.shortBorrowRateHourly,
    intervalSeconds: 3600,
    basis: 'JLP borrowing cost paid by both sides, not peer-to-peer funding',
    slot: m.slot,
  };
}
type RawPosition = {
  asset: string;
  positionPubkey: string;
  side: 'long' | 'short';
  sizeUsd: string;
  collateralUsd: string;
  entryPriceUsd: string;
  markPriceUsd: string;
  liquidationPriceUsd: string;
  tpslRequests: unknown[];
  pnlAfterFeesUsd?: string;
  leverage?: string;
  borrowFeesUsd?: string;
  totalFeesUsd?: string;
};
export async function positions(owner: string) {
  owner = walletKey(owner, 'JUPPERPS_AUTHORITY');
  const result = await api<{ dataList: RawPosition[] }>(`positions?walletAddress=${owner}`);
  if (!Array.isArray(result.dataList)) throw new Error('invalid Jupiter positions response');
  return result.dataList.map((p) => ({
    authority: owner,
    venue: id,
    cluster: 'mainnet-beta',
    market: p.asset,
    positionPubkey: p.positionPubkey,
    side: p.side,
    sizeUsd: fromMicroUsd(p.sizeUsd),
    collateralUsd: fromMicroUsd(p.collateralUsd),
    entryPrice: fromMicroUsd(p.entryPriceUsd),
    markPrice: fromMicroUsd(p.markPriceUsd),
    liquidationPrice: fromMicroUsd(p.liquidationPriceUsd),
    unrealizedPnlUsd: fromMicroUsd(p.pnlAfterFeesUsd),
    borrowFeesUsd: fromMicroUsd(p.borrowFeesUsd),
    totalFeesUsd: fromMicroUsd(p.totalFeesUsd),
    leverage: p.leverage == null ? null : Number(p.leverage),
    tpslRequests: p.tpslRequests,
    raw: p,
    rawUsdUnit: 'micro-USD',
  }));
}
async function positionOf(owner: string, position: string | undefined, market: string) {
  if (!position) throw new Error('position public key is required');
  try {
    new PublicKey(position);
  } catch {
    throw new Error('invalid position public key');
  }
  const row = (await positions(owner)).find((p) => p.positionPubkey === position);
  if (!row || row.sizeUsd == null || row.sizeUsd <= 0)
    throw new Error('no open Jupiter position for this owner');
  if (row.market !== market.toUpperCase().replace(/-PERP$/, ''))
    throw new Error('invalid position market');
  return row;
}
type BuildResponse = {
  serializedTxBase64: string;
  quote?: Record<string, string>;
  requireKeeperSignature?: boolean;
  txMetadata: { blockhash: string; lastValidBlockHeight: string };
  positionPubkey?: string;
};
function quoteOf(result: BuildResponse) {
  return result.quote
    ? {
        entryPrice: fromMicroUsd(result.quote.averagePriceUsd),
        liquidationPrice: fromMicroUsd(result.quote.liquidationPriceUsd),
        notionalUsd: fromMicroUsd(result.quote.positionSizeUsd),
        collateralUsd: fromMicroUsd(result.quote.positionCollateralUsd),
        openFeeUsd: fromMicroUsd(result.quote.openFeeUsd),
        closeFeeUsd: fromMicroUsd(result.quote.closeFeeUsd),
        raw: result.quote,
        rawUsdUnit: 'micro-USD',
      }
    : undefined;
}
/**
 * Jupiter `/v2` returns transactions that a Jupiter keeper co-signs: the wallet signs the bytes
 * unchanged and Jupiter's `transaction/execute` adds its signature and broadcasts (the official
 * CLI's flow). Those are simulated as built and returned as `signing: 'cosigned'`. A wallet-only
 * transaction still goes through the shared budget/simulation/sender path.
 */
async function unsigned(
  result: BuildResponse,
  owner: string,
  action: string,
): Promise<
  | (Omit<CosignedCandidate, 'expiresAt'> & { position?: string; venue: 'jupperps' })
  | (Awaited<ReturnType<typeof prepareUnsigned>> & {
      quote: ReturnType<typeof quoteOf>;
      position?: string;
      venue: string;
    })
> {
  const tx = VersionedTransaction.deserialize(Buffer.from(result.serializedTxBase64, 'base64'));
  const conn = await mainnetConnection('JUPPERPS_RPC');
  const { message } = await decompileTrade(tx, conn);
  if (!message.instructions.some((ix) => ix.programId.equals(PROGRAM)))
    throw new Error('invalid Jupiter Perps transaction program');
  if (tx.message.header.numRequiredSignatures > 1) {
    const sim = await simulateCosigned(result.serializedTxBase64, owner, conn, JUPITER_PROGRAMS);
    return {
      signing: 'cosigned',
      venue: 'jupperps',
      signWith: owner,
      transaction: result.serializedTxBase64,
      coSigners: sim.coSigners,
      submit: {},
      action,
      computeUnits: sim.unitsConsumed,
      simulation: { sigVerify: false, ok: true, unitsConsumed: sim.unitsConsumed },
      quote: quoteOf(result),
      position: result.positionPubkey,
    };
  }
  assertUnsigned(tx, owner);
  const prepared = await prepareUnsigned(tx, owner, 'JUPPERPS_RPC');
  return { ...prepared, quote: quoteOf(result), position: result.positionPubkey, venue: id };
}
export async function buildOpen(input: OpenInput) {
  const owner = walletKey(input.owner || input.authority, 'JUPPERPS_AUTHORITY');
  const q = await perpQuote(input),
    bps = slippage(input.slippageBps);
  const result = await api<BuildResponse>('positions/increase', {
    asset: q.market,
    inputToken: 'USDC',
    inputTokenAmount: toMicroUsd(input.usd),
    side: input.side,
    leverage: String(input.leverage),
    maxSlippageBps: String(bps),
    walletAddress: owner,
  });
  return unsigned(result, owner, 'increase-position');
}
export async function buildClose(input: CloseInput) {
  const owner = walletKey(input.owner || input.authority, 'JUPPERPS_AUTHORITY');
  const bps = slippage(input.slippageBps);
  await positionOf(owner, input.position, input.market);
  return unsigned(
    await api<BuildResponse>('positions/decrease', {
      positionPubkey: input.position,
      receiveToken: 'USDC',
      entirePosition: true,
      maxSlippageBps: String(bps),
    }),
    owner,
    'decrease-position',
  );
}
export async function buildTpsl(input: TriggerInput) {
  const owner = walletKey(input.owner || input.authority, 'JUPPERPS_AUTHORITY');
  const p = await positionOf(owner, input.position, input.market);
  if (p.markPrice == null || !(p.markPrice > 0)) throw new Error('Jupiter mark price unavailable');
  const legs = triggers(input, p.side, p.markPrice).map((leg) => ({
    ...leg,
    triggerPrice: toMicroUsd(Number(leg.triggerPrice)),
  }));
  return unsigned(
    await api<BuildResponse>('tpsl', {
      walletAddress: owner,
      positionPubkey: p.positionPubkey,
      tpsl: legs,
    }),
    owner,
    'create-tpsl',
  );
}

/** The v2 increase/decrease endpoints accept a zero size delta for collateral-only orders. */
export async function buildCollateral(input: CloseInput & { owner: string; usdc: number }, direction: 'deposit' | 'withdraw') {
  const position = await positionOf(input.owner, input.position, input.market);
  const adding = direction === 'deposit';
  const raw = toMicroUsd(input.usdc);
  const result = await api<BuildResponse>(adding ? 'positions/increase' : 'positions/decrease', {
    ...(adding
      ? { asset: position.market, side: position.side, inputToken: 'USDC', inputTokenAmount: raw, walletAddress: input.owner }
      : { positionPubkey: position.positionPubkey, receiveToken: 'USDC', collateralUsdDelta: raw, entirePosition: false }),
    maxSlippageBps: String(slippage(input.slippageBps)),
    sizeUsdDelta: '0',
  });
  if (result.positionPubkey !== position.positionPubkey || result.quote?.sizeUsdDelta !== '0')
    throw new Error('Jupiter did not return a collateral-only adjustment for the selected position');
  return unsigned(result, input.owner, adding ? 'increase-position' : 'decrease-position');
}
