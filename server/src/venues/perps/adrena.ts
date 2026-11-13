/** ABI subset pinned to AdrenaFoundation/adrena-abi 73f7f911; no SDK wallet/env helpers. */
import { BorshCoder, BN, type Idl } from '@anchor-lang/core';
import {
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  type Connection,
} from '@solana/web3.js';
import {
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
} from '@solana/spl-token';
import idl from './adrena-accounts.json' with { type: 'json' };
import {
  mainnetConnection,
  prepareUnsigned,
  walletKey,
  slippage,
  triggers,
  type OpenInput,
  type CloseInput,
  type TriggerInput,
  type AccountInput,
} from './shared.js';
import { positive, fresh } from './public-api.js';
import { feeLine } from '../../trade/fees.js';
export const id = 'adrena',
  label = 'Adrena';
export const PROGRAM = new PublicKey(idl.address);
const coder = new BorshCoder(idl as unknown as Idl);
const USDC = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
const DEFAULT = PublicKey.default.toBase58();
const pda = (...seeds: (Buffer | string)[]) =>
  PublicKey.findProgramAddressSync(
    seeds.map((s) => (typeof s === 'string' ? Buffer.from(s) : s)),
    PROGRAM,
  )[0];
// The pinned public ABI decoder returns snake_case fields and BN integers.
type Data = Record<string, any>;
async function decode(conn: Connection, key: PublicKey, kind: string): Promise<Data> {
  const a = await conn.getAccountInfo(key);
  if (!a || !a.owner.equals(PROGRAM)) throw new Error('Live Adrena account unavailable');
  return coder.accounts.decode(kind, a.data);
}
const text = (s: { value: number[]; length: number }) =>
  Buffer.from(s.value).subarray(0, s.length).toString('utf8');
type Market = {
  market: string;
  pool: PublicKey;
  poolData: Data;
  custody: PublicKey;
  data: Data;
  stable: PublicKey;
  stableData: Data;
  markPrice: number;
  maxLeverage: number;
};
async function readSnapshot() {
  const conn = await mainnetConnection('ADRENA_RPC');
  const oracle = await decode(conn, pda('oracle'), 'Oracle');
  const pools = await Promise.all(
    ['main-pool', 'commodities-pool'].map(async (name) => {
      const pool = pda('pool', name),
        poolData = await decode(conn, pool, 'Pool');
      const keys = [...poolData.custodies, ...poolData.synthetic_custodies].filter(
        (k: PublicKey) => k.toBase58() !== DEFAULT,
      ) as PublicKey[];
      const custodyData = await Promise.all(
        keys.map(async (custody) => ({ custody, data: await decode(conn, custody, 'Custody') })),
      );
      const stable = custodyData.find((c) => c.data.mint.equals(USDC));
      if (!stable) throw new Error('Live Adrena USDC custody unavailable');
      return custodyData
        .filter((c) => !c.data.is_stable)
        .map(({ custody, data }): Market => {
          const feed = oracle.prices
            .filter((p: Data) => text(p.name) === text(data.trade_oracle))
            .sort(
              (a: Data, b: Data) => Number(b.timestamp.toString()) - Number(a.timestamp.toString()),
            )[0];
          if (!feed) throw new Error('Live Adrena oracle feed unavailable');
          const market = text(data.trade_oracle).replace(/USD$/, '');
          return {
            market,
            pool,
            poolData,
            custody,
            data,
            stable: stable.custody,
            stableData: stable.data,
            markPrice: positive(Number(feed.price.toString()) * 10 ** feed.exponent),
            maxLeverage: data.pricing.max_initial_leverage / 10_000,
            // Timestamp is checked for tradable quotes, not to hide closed-session market discovery.
            ...{ timestamp: Number(feed.timestamp.toString()) },
          };
        });
    }),
  );
  return { conn, markets: pools.flat() };
}
let cached: { until: number; promise: ReturnType<typeof readSnapshot> } | undefined;
async function snapshot() {
  if (cached && cached.until > Date.now()) return cached.promise;
  const entry = { until: Date.now() + 5000, promise: readSnapshot() };
  cached = entry;
  void entry.promise.catch(() => {
    if (cached === entry) cached = undefined;
  });
  return entry.promise;
}
async function marketOf(value: string) {
  const s = await snapshot(),
    m = s.markets.find((m) => m.market === value || m.custody.toBase58() === value);
  if (!m) throw new Error('unknown Adrena market');
  return { ...s, m };
}
export async function perpMarkets() {
  return (await snapshot()).markets.map((m) => ({
    market: m.market,
    name: m.market,
    markPrice:
      Date.now() - (m as Market & { timestamp: number }).timestamp * 1000 < 30_000
        ? m.markPrice
        : null,
    oracleStatus: 'cached; fresh check required before quote',
    maxLeverage: m.maxLeverage,
    marketAddress: m.custody.toBase58(),
    status: m.data.allow_trade && m.poolData.allow_trade ? 'active' : 'paused',
    takerFeeRate: 0,
    closeFeeRate: m.data.fees.close_position / 10_000,
    borrowRatePerHour: Number(m.data.borrow_rate_state.current_rate.toString()) / 1e9,
  }));
}
/**
 * Adrena prices every order from its on-chain oracle cache unless the transaction carries
 * Autonom-signed prices, which no public endpoint provides. A stale cache therefore blocks
 * opens, closes and TP/SL alike (program error MissingOraclePrice, 6088).
 */
export async function oracleState() {
  const latest = Math.max(
    ...(await snapshot()).markets.map((m) => (m as Market & { timestamp: number }).timestamp),
  );
  return {
    fresh: Date.now() - latest * 1000 < 30_000,
    updatedAt: new Date(latest * 1000).toISOString(),
  };
}
export async function price(market: string) {
  const { m } = await marketOf(market);
  fresh((m as Market & { timestamp: number }).timestamp, 1000);
  return m.markPrice;
}
export async function funding(market: string) {
  const { m } = await marketOf(market);
  return {
    market: m.market,
    kind: 'borrow-and-virtual-funding',
    borrowRatePerHour: Number(m.data.borrow_rate_state.current_rate.toString()) / 1e9,
    note: 'Borrow and virtual funding depend on custody utilization and position side; not an opening fee.',
  };
}
export async function perpQuote(input: OpenInput) {
  const { m } = await marketOf(input.market);
  fresh((m as Market & { timestamp: number }).timestamp, 1000);
  if (!m.data.allow_trade || !m.poolData.allow_trade) throw new Error('Adrena market is paused');
  if (!['long', 'short'].includes(input.side) || !Number.isFinite(input.usd) || input.usd <= 0)
    throw new Error('invalid order');
  if (!Number.isFinite(input.leverage) || input.leverage < 1 || input.leverage > m.maxLeverage)
    throw new Error('invalid leverage');
  const notional = input.usd * input.leverage,
    synthetic = !!m.data.is_synthetic;
  const collateral = input.side === 'short' || synthetic ? m.stableData : m.data;
  const available =
    ((Number(collateral.assets.owned.toString()) - Number(collateral.assets.locked.toString())) /
      10 ** collateral.decimals) *
    (collateral.is_stable ? 1 : m.markPrice);
  const side = input.side === 'long' ? m.data.long_positions : m.data.short_positions;
  const max =
    Number(
      (input.side === 'long'
        ? m.data.pricing.max_cumulative_long_position_size_usd
        : m.data.pricing.max_cumulative_short_position_size_usd
      ).toString(),
    ) / 1e6;
  if (
    notional > available ||
    notional > Number(m.data.pricing.max_position_locked_usd.toString()) / 1e6 ||
    notional + Number(side.size_usd.toString()) / 1e6 > max
  )
    throw new Error('insufficient Adrena reserves or market capacity');
  // Crypto longs swap USDC into the principal token; this dynamic swap cost is not safely anonymous-quotable.
  const swapRequired = input.side === 'long' && !synthetic;
  return {
    market: m.market,
    side: input.side,
    entryPrice: m.markPrice,
    baseUnits: notional / m.markPrice,
    notionalUsd: notional,
    collateralUsd: input.usd,
    leverage: input.leverage,
    fee: 0,
    closeFeeRate: m.data.fees.close_position / 10_000,
    comparable: !swapRequired,
    quoteBasis: 'Oracle entry and reserve capacity; dynamic collateral swap excluded',
    collateralNote: swapRequired
      ? 'USDC is swapped into principal collateral; quote excluded from ranking until simulated costs are known.'
      : 'USDC collateral',
    liquidationPrice: null,
    liquidationBasis: 'Requires live position, borrow and virtual funding state',
    liquidity: { kind: 'pool-reserves', availableUsd: available, depthChecked: true },
    platformFee: feeLine(0, '0', null, 'not_applied'),
    cluster: 'mainnet-beta' as const,
  };
}
async function ownerPositions(owner: string) {
  walletKey(owner, 'ADRENA_AUTHORITY');
  const s = await snapshot(),
    authority = new PublicKey(owner);
  const candidates = s.markets.flatMap((m) =>
    (['long', 'short'] as const).map((side) => ({
      m,
      side,
      address: pda(
        'position',
        authority.toBuffer(),
        m.pool.toBuffer(),
        m.custody.toBuffer(),
        Buffer.from([side === 'long' ? 1 : 2]),
      ),
    })),
  );
  const accounts = await s.conn.getMultipleAccountsInfo(candidates.map((c) => c.address));
  return {
    ...s,
    positions: candidates.flatMap((c, i) => {
      const a = accounts[i];
      if (!a) return [];
      if (!a.owner.equals(PROGRAM)) throw new Error('invalid Adrena position program');
      const data: Data = coder.accounts.decode('Position', a.data);
      if (!data.owner.equals(authority)) throw new Error('invalid Adrena position owner');
      return [{ ...c, data }];
    }),
  };
}
export async function positions(owner: string, _options?: AccountInput) {
  return (await ownerPositions(owner)).positions.map((p) => ({
    market: p.m.market,
    position: p.address.toBase58(),
    side: p.side,
    entryPrice: Number(p.data.price.toString()) / 1e10,
    sizeUsd: Number(p.data.size_usd.toString()) / 1e6,
    unrealizedPnlUsd: null,
  })); // Do not present the SDK's absolute-value long P&L as a profit.
}
function instruction(name: string, accounts: Record<string, PublicKey>, params: Data) {
  const spec = idl.instructions.find((i) => i.name === name);
  if (!spec) throw new Error('unknown Adrena instruction');
  return new TransactionInstruction({
    programId: PROGRAM,
    keys: spec.accounts.map((a) => {
      const pubkey =
        accounts[a.name] ??
        ('address' in a
          ? new PublicKey(a.address!)
          : 'optional' in a && a.optional
            ? PROGRAM
            : undefined);
      if (!pubkey) throw new Error('invalid Adrena instruction account');
      return {
        pubkey,
        isSigner: 'signer' in a && !!a.signer,
        isWritable: !pubkey.equals(PROGRAM) && 'writable' in a && !!a.writable,
      };
    }),
    data: coder.instruction.encode(name, { params }),
  });
}
async function pack(conn: Connection, owner: PublicKey, instructions: TransactionInstruction[]) {
  const lut = await conn.getAddressLookupTable(
    new PublicKey('4PZaPEXPzMLuBSKgZUvpzLi3zGXJ1pSz6NTKrtoXUd4q'),
  );
  return new VersionedTransaction(
    new TransactionMessage({
      payerKey: owner,
      recentBlockhash: (await conn.getLatestBlockhash()).blockhash,
      instructions,
    }).compileToV0Message(lut.value ? [lut.value] : []),
  );
}
async function baseAccounts(conn: Connection, owner: PublicKey, m: Market, side: 'long' | 'short') {
  const profile = pda('user_profile', owner.toBuffer());
  const profileInfo = await conn.getAccountInfo(profile);
  let referrer: PublicKey | undefined;
  if (profileInfo?.owner.equals(PROGRAM)) {
    const data: Data = coder.accounts.decode('UserProfile', profileInfo.data);
    // A referrer is a profile PDA in the canonical ABI, not an arbitrary fee destination.
    if (data.referrer_profile && !data.referrer_profile.equals(PublicKey.default))
      referrer = data.referrer_profile;
  }
  return {
    owner,
    caller: owner,
    payer: owner,
    pool: m.pool,
    custody: m.custody,
    position: pda(
      'position',
      owner.toBuffer(),
      m.pool.toBuffer(),
      m.custody.toBuffer(),
      Buffer.from([side === 'long' ? 1 : 2]),
    ),
    cortex: pda('cortex'),
    oracle: pda('oracle'),
    transfer_authority: pda('transfer_authority'),
    ...(profileInfo ? { user_profile: profile } : {}),
    ...(referrer ? { referrer_profile: referrer } : {}),
  };
}
export async function buildOpenCandidate(input: OpenInput) {
  const owner = new PublicKey(walletKey(input.owner ?? input.authority, 'ADRENA_AUTHORITY'));
  const quote = await perpQuote(input),
    { conn, m } = await marketOf(input.market);
  const accounts = await baseAccounts(conn, owner, m, input.side);
  const synthetic = !!m.data.is_synthetic,
    long = input.side === 'long';
  const collateral = long && !synthetic ? m.data : m.stableData;
  const ata = getAssociatedTokenAddressSync(USDC, owner),
    collateralAta = getAssociatedTokenAddressSync(collateral.mint, owner);
  const bound = m.markPrice * (1 + ((long ? 1 : -1) * slippage(input.slippageBps)) / 10_000);
  const params = {
    price: new BN(Math.floor(bound * 1e10).toString()),
    collateral: new BN(Math.floor(input.usd * 1e6).toString()),
    leverage: Math.floor(input.leverage * 10_000),
    oracle_prices: null,
    multi_oracle_prices: null,
  };
  const instructions = [
    createAssociatedTokenAccountIdempotentInstruction(owner, collateralAta, owner, collateral.mint),
  ];
  const exists = await conn.getAccountInfo(accounts.position);
  const name = synthetic
    ? `${exists ? 'increase' : 'open'}_position_${input.side}`
    : `open_or_increase_position_with_swap_${input.side}`;
  instructions.push(
    instruction(
      name,
      {
        ...accounts,
        funding_account: ata,
        collateral_account: collateralAta,
        receiving_custody: m.stable,
        receiving_custody_token_account: m.stableData.token_account,
        principal_custody: m.custody,
        principal_custody_token_account: m.data.token_account,
        collateral_custody: long && !synthetic ? m.custody : m.stable,
        collateral_custody_token_account: collateral.token_account,
      },
      params,
    ),
  );
  return { transaction: await pack(conn, owner, instructions), quote };
}
export async function buildOpen(input: OpenInput) {
  const owner = walletKey(input.owner ?? input.authority, 'ADRENA_AUTHORITY'),
    result = await buildOpenCandidate(input);
  return {
    ...(await prepareUnsigned(result.transaction, owner, 'ADRENA_RPC')),
    quote: result.quote,
  };
}
async function positionOf(input: CloseInput) {
  const owner = new PublicKey(walletKey(input.owner ?? input.authority, 'ADRENA_AUTHORITY')),
    s = await ownerPositions(owner.toBase58());
  const matches = s.positions.filter(
    (p) =>
      p.m.market === input.market && (!input.position || p.address.toBase58() === input.position),
  );
  if (matches.length !== 1) throw new Error('specify an exact Adrena position');
  fresh((matches[0]!.m as Market & { timestamp: number }).timestamp, 1000);
  return { owner, ...s, p: matches[0]! };
}
export async function buildClose(input: CloseInput) {
  const { conn, owner, p } = await positionOf(input),
    collateral = await decode(conn, p.data.collateral_custody, 'Custody');
  const ata = getAssociatedTokenAddressSync(collateral.mint, owner),
    accounts = await baseAccounts(conn, owner, p.m, p.side);
  const bound =
    p.m.markPrice * (1 + ((p.side === 'long' ? -1 : 1) * slippage(input.slippageBps)) / 10_000);
  const tx = await pack(conn, owner, [
    createAssociatedTokenAccountIdempotentInstruction(owner, ata, owner, collateral.mint),
    instruction(
      `close_position_${p.side}`,
      {
        ...accounts,
        receiving_account: ata,
        collateral_custody: p.data.collateral_custody,
        collateral_custody_token_account: collateral.token_account,
      },
      {
        price: new BN(Math.floor(bound * 1e10).toString()),
        percentage: new BN(10_000),
        oracle_prices: null,
        multi_oracle_prices: null,
      },
    ),
  ]);
  return prepareUnsigned(tx, owner.toBase58(), 'ADRENA_RPC');
}
export async function buildTpsl(input: TriggerInput) {
  const { conn, owner, p } = await positionOf(input);
  triggers(input, p.side, p.m.markPrice);
  const accounts = await baseAccounts(conn, owner, p.m, p.side),
    instructions: TransactionInstruction[] = [];
  if (input.takeProfit != null)
    instructions.push(
      instruction(`set_take_profit_${p.side}`, accounts, {
        take_profit_limit_price: new BN(Math.floor(input.takeProfit * 1e10).toString()),
      }),
    );
  if (input.stopLoss != null)
    instructions.push(
      instruction(`set_stop_loss_${p.side}`, accounts, {
        stop_loss_limit_price: new BN(Math.floor(input.stopLoss * 1e10).toString()),
        close_position_price: null,
      }),
    );
  return prepareUnsigned(await pack(conn, owner, instructions), owner.toBase58(), 'ADRENA_RPC');
}
