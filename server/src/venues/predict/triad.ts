/**
 * Triad Markets (triadmarkets.app) on Solana mainnet, program
 * TRDwq3BN4mP3m9KsuNUWSN6QDff93VKGSwE95Jbr9Ss, through the pinned official SDK
 * @triadxyz/triad-protocol 4.4.4 (reads, PDAs, fee maths and the IDL-backed instruction
 * builders). The SDK's own send path is never used: its methods sign and send through the
 * provider wallet when signer and payer match, so instructions are built with
 * `program.methods` and compiled here as owner-only unsigned transactions.
 *
 * Model: a two-sided order book per market, Hype (= YES) and Flop (= NO). Trades spend and
 * credit a per-user predictor balance in USDC, held under a frontend "customer"; a buy first
 * deposits any shortfall from the wallet's USDC.
 */
import { createRequire } from 'node:module';
import { keptRead } from './keptRead.js';
import {
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
  type Connection,
  type TransactionInstruction,
} from '@solana/web3.js';
import type * as TriadSdk from '@triadxyz/triad-protocol';
import { mainnetConnection, withScanConnection } from '../perps/shared.js';
import {
  PredictionError,
  USDC,
  address,
  platformFee,
  prepare,
  rawAmount,
  walletKey,
  type TradeInput,
} from './shared.js';

const sdk = createRequire(import.meta.url)('@triadxyz/triad-protocol') as typeof TriadSdk & {
  default: typeof TriadSdk.default;
};
const TriadProtocol = sdk.default;
// The SDK's own bn.js, so instruction arguments encode with the same BN its Anchor expects.
const BN = createRequire(createRequire(import.meta.url).resolve('@triadxyz/triad-protocol'))(
  'bn.js',
) as typeof import('@coral-xyz/anchor').BN;
export const PROGRAM = new PublicKey('TRDwq3BN4mP3m9KsuNUWSN6QDff93VKGSwE95Jbr9Ss');
/** Triad Markets' own frontend customer (on chain: authority DqL77…, marketFeeBps 500). */
export const CUSTOMER_ID = 7;
/** The SDK prices every market order with this base fee before the customer's fee. */
const SDK_BASE_FEE_BPS = 500;
const BOOK_ORDER_NULL = '61';
export const API = 'https://beta.triadmarkets.app/api';

type Side = 'yes' | 'no';
const direction = (side: Side) => (side === 'yes' ? 'hype' : 'flop');
const encoded = (side: Side) => (side === 'yes' ? { hype: {} } : { flop: {} });

/** On-chain prices and shares are micro-units: 536257 is $0.536257 a share. */
export function microToUsd(value: string | number | bigint): number {
  const raw = BigInt(value);
  if (raw < 0n || raw > 1_000_000n) throw new PredictionError('Price out of range', 502);
  return Number(raw) / 1e6;
}
export function micro(value: string | number | bigint): string {
  const raw = BigInt(value);
  const fraction = (raw % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '');
  return fraction ? `${raw / 1_000_000n}.${fraction}` : String(raw / 1_000_000n);
}
/** Fixed-width on-chain strings are space/NUL padded. */
export function text(value: string): string {
  return value.replace(/[\s\0]+$/, '');
}
type Book = Awaited<ReturnType<InstanceType<typeof TriadProtocol>['trade']['getOrderBook']>>;
type BookOrder = Book['hype']['ask'][number];
const open = (o: BookOrder) => BigInt(o.totalShares) - BigInt(o.filledShares);
/** Best resting prices per side, USD 0–1; null when that side of the book is empty. */
export function top(book: Pick<Book, 'hype' | 'flop'>) {
  const best = (orders: BookOrder[], pick: 'min' | 'max') => {
    const prices = orders.filter((o) => open(o) > 0n).map((o) => BigInt(o.price));
    if (!prices.length) return null;
    return microToUsd(prices.reduce((a, b) => ((pick === 'min' ? b < a : b > a) ? b : a)));
  };
  return {
    yes: { ask: best(book.hype.ask, 'min'), bid: best(book.hype.bid, 'max') },
    no: { ask: best(book.flop.ask, 'min'), bid: best(book.flop.bid, 'max') },
  };
}

function readOnlyWallet(owner: PublicKey) {
  const refuse = async (): Promise<never> => {
    throw new Error('Signing is external; XORR holds no Triad signer');
  };
  return {
    publicKey: owner,
    signTransaction: refuse,
    signAllTransactions: refuse,
    payer: undefined,
  };
}
type Options = ConstructorParameters<typeof TriadProtocol>[2];
/** The SDK pins its own web3.js copy; its Connection type differs only nominally. */
function triadClient(connection: Connection, owner: PublicKey, options: Options) {
  return new TriadProtocol(
    connection as unknown as ConstructorParameters<typeof TriadProtocol>[0],
    readOnlyWallet(owner) as unknown as ConstructorParameters<typeof TriadProtocol>[1],
    options,
  );
}
async function context(owner = PublicKey.default) {
  const connection = await mainnetConnection('TRIAD_RPC');
  const client = triadClient(connection, owner, { commitment: 'confirmed', payer: owner });
  return { connection, client };
}
type Client = Awaited<ReturnType<typeof context>>['client'];
type Market = Awaited<ReturnType<Client['market']['getMarketById']>>;

export function describeMarket(m: Market, now = Date.now() / 1000) {
  const end = Number(m.marketEnd),
    resolved = m.winningDirection !== 'None';
  return {
    venue: 'triad' as const,
    market: m.marketId,
    address: m.address,
    event: m.poolId ? String(m.poolId) : m.marketId,
    question: text(m.question),
    category: null,
    collateralMint: m.mint,
    yesLabel: 'Hype',
    noLabel: 'Flop',
    // The program's stored mark for each side, micro-USD on chain.
    yesPrice: microToUsd(m.hypePrice),
    noPrice: microToUsd(m.flopPrice),
    yesCents: microToUsd(m.hypePrice) * 100,
    noCents: microToUsd(m.flopPrice) * 100,
    volumeUsdc: micro(m.volume),
    yesLiquidityUsdc: micro(m.hypeLiquidity),
    noLiquidityUsdc: micro(m.flopLiquidity),
    feeBps: m.feeBps,
    startTs: Number(m.marketStart),
    endTs: end,
    resolved,
    winner: resolved
      ? (({ Hype: 'yes', Flop: 'no', Draw: 'draw' } as const)[m.winningDirection as 'Hype'] ?? null)
      : null,
    payoutAllowed: m.isAllowedToPayout,
    tradable: !resolved && end > now && m.mint === USDC.toBase58(),
    cluster: 'mainnet-beta' as const,
    observedAt: new Date().toISOString(),
  };
}

/**
 * Every Triad market, from one program scan. The list answers from the last scan for up to fifteen minutes while the
 * next one runs (`keptRead`), so nobody waits on the scan after the first; a market's own page reads it fresh.
 */
const marketScan = keptRead(
  () =>
    withScanConnection('TRIAD_RPC', async (connection) => {
      const client = triadClient(connection, PublicKey.default, { commitment: 'confirmed' });
      return client.market.getAllMarkets();
    }),
  // Two hours usable (2026-11-19): the first visitor after a quiet spell sees the last list at once while a fresh scan
  // runs, instead of waiting ~18 s for it; a market's own page still reads its account fresh.
  { fresh: 60_000, usable: 2 * 60 * 60_000 },
);
const allMarkets = (): Promise<Market[]> => marketScan.get();
export async function markets(input: { includeClosed?: boolean } = {}) {
  return (await allMarkets())
    .map((m) => describeMarket(m))
    .filter((m) => input.includeClosed || m.tradable)
    .sort((a, b) =>
      Number(BigInt(b.volumeUsdc.split('.')[0]!) - BigInt(a.volumeUsdc.split('.')[0]!)),
    );
}
function marketId(id: string) {
  if (!/^\d{1,16}$/.test(id) || !Number.isSafeInteger(Number(id)))
    throw new PredictionError('Triad market IDs are integers');
  return Number(id);
}
/** A market's account address, for reading the transactions that touched it (`triad-history.ts`). */
export function marketAddress(id: string): PublicKey {
  return sdk.getMarketPDA(PROGRAM, marketId(id));
}
const sdkRequire = createRequire(createRequire(import.meta.url).resolve('@triadxyz/triad-protocol'));
let coder: InstanceType<typeof import('@coral-xyz/anchor').BorshCoder>['events'] | undefined;
/** The program's event decoder, from the IDL the SDK bundles (its own Anchor copy); no connection is needed. */
export function eventCoder() {
  if (!coder) {
    const { BorshCoder } = sdkRequire('@coral-xyz/anchor') as typeof import('@coral-xyz/anchor');
    const idl = sdkRequire('./types/idl_triad_protocol.json') as ConstructorParameters<typeof BorshCoder>[0];
    coder = new BorshCoder(idl).events;
  }
  return coder;
}
async function onChainMarket(c: Awaited<ReturnType<typeof context>>, id: string) {
  const pda = sdk.getMarketPDA(PROGRAM, marketId(id));
  const info = await c.connection.getAccountInfo(pda, 'confirmed');
  if (!info || !info.owner.equals(PROGRAM)) throw new PredictionError('Triad market not found');
  return c.client.market.getMarketById(marketId(id));
}
/** Markets without an order book account have no resting orders on either side. */
async function orderBook(c: Awaited<ReturnType<typeof context>>, id: number) {
  const info = await c.connection.getAccountInfo(sdk.getOrderBookPDA(PROGRAM, id), 'confirmed');
  if (!info)
    return { hype: { bid: [], ask: [] }, flop: { bid: [], ask: [] } } as Pick<
      Book,
      'hype' | 'flop'
    >;
  return c.client.trade.getOrderBook(id);
}
const marketReads = new Map<string, { at: number; promise: Promise<ReturnType<typeof describeMarket> & { book: ReturnType<typeof top> }> }>();
/**
 * One market with the top of its book. Reads of the same market within five seconds share one set of RPC calls: the
 * app opens a page and prefetches it at once, and on the public RPC two bursts of three reads drew a 429.
 */
export async function market(id: string) {
  marketId(id);
  const hit = marketReads.get(id);
  if (hit && Date.now() - hit.at < 5_000) return hit.promise;
  const entry = {
    at: Date.now(),
    promise: (async () => {
      const c = await context();
      const m = await onChainMarket(c, id);
      const book = await orderBook(c, Number(m.marketId));
      return { ...describeMarket(m), book: top(book) };
    })(),
  };
  marketReads.set(id, entry);
  entry.promise.catch(() => {
    if (marketReads.get(id) === entry) marketReads.delete(id);
  });
  if (marketReads.size > 500) marketReads.delete(marketReads.keys().next().value!);
  return entry.promise;
}
/** Pool titles change rarely; one scan serves every list for ten minutes, and its last answer for hours after. */
const poolScan = keptRead(
  () =>
    withScanConnection('TRIAD_RPC', async (connection) =>
      triadClient(connection, PublicKey.default, { commitment: 'confirmed' }).market.getAllPools(),
    ),
  { fresh: 10 * 60_000, usable: 6 * 60 * 60_000 },
);
const allPools = () => poolScan.get();
/** Starts both scans at boot, so the first person to open Predict is not the one who waits for them. */
export function warmScans(): void {
  marketScan.warm();
  poolScan.warm();
}
export async function events(input: { includeClosed?: boolean } = {}) {
  const rows = await markets(input);
  const pools = new Map<string, typeof rows>();
  for (const m of rows) pools.set(m.event, [...(pools.get(m.event) ?? []), m]);
  const named = await allPools();
  const titles = new Map(named.map((p) => [String(p.id), text(p.question)]));
  return [...pools].map(([eventId, list]) => ({
    venue: 'triad' as const,
    eventId,
    title: titles.get(eventId) ?? list[0]!.question,
    category: null,
    markets: list,
  }));
}
export async function event(id: string) {
  const row = (await events({ includeClosed: true })).find((e) => e.eventId === id);
  if (!row) throw new PredictionError('Triad event not found');
  return row;
}
export async function prices(id: string) {
  const m = await market(id);
  return {
    venue: 'triad' as const,
    market: id,
    yesCents: m.yesCents,
    noCents: m.noCents,
    book: {
      yes: {
        askCents: m.book.yes.ask == null ? null : m.book.yes.ask * 100,
        bidCents: m.book.yes.bid == null ? null : m.book.yes.bid * 100,
      },
      no: {
        askCents: m.book.no.ask == null ? null : m.book.no.ask * 100,
        bidCents: m.book.no.bid == null ? null : m.book.no.bid * 100,
      },
    },
    basis: 'yes/noCents: the program’s stored mark; book: best resting orders, before Triad’s fee',
    observedAt: m.observedAt,
  };
}

type Customer = Awaited<ReturnType<Client['customer']['getCustomerById']>>;
type Fill = { order: BookOrder; shares: bigint; usdc: bigint; price: number };
/** The SDK's own matching walk (trade.js marketBidOrder/marketAskOrder), returned as fills. */
export function matchBuy(
  asks: BookOrder[],
  usdcRaw: bigint,
  predictor: string,
  marketFeeBps: number,
): Fill[] {
  const fills: Fill[] = [];
  let remaining = usdcRaw;
  for (const order of [...asks].sort((a, b) => Number(a.price) - Number(b.price))) {
    if (remaining <= 0n) break;
    if (order.authority === predictor) continue;
    const adjusted = BigInt(
      Math.floor(sdk.applyBuyFee(Number(order.price) / 1e6, SDK_BASE_FEE_BPS, marketFeeBps) * 1e6),
    );
    const shares = [(remaining * 1_000_000n) / adjusted, open(order)].reduce((a, b) =>
      a < b ? a : b,
    );
    if (shares <= 0n) continue;
    const usdc = (shares * adjusted) / 1_000_000n;
    if (usdc <= 0n) continue;
    fills.push({ order, shares, usdc, price: Number(adjusted) / 1e6 });
    remaining -= usdc;
  }
  return fills;
}
export function matchSell(
  bids: BookOrder[],
  sharesRaw: bigint,
  predictor: string,
  marketFeeBps: number,
): Fill[] {
  const fills: Fill[] = [];
  let remaining = sharesRaw;
  for (const order of [...bids].sort((a, b) => Number(b.price) - Number(a.price))) {
    if (remaining <= 0n) break;
    if (order.authority === predictor || order.linkedBookOrderId !== BOOK_ORDER_NULL) continue;
    const shares = [remaining, open(order)].reduce((a, b) => (a < b ? a : b));
    if (shares <= 0n) continue;
    const adjusted = BigInt(
      Math.floor(sdk.applySellFee(Number(order.price) / 1e6, SDK_BASE_FEE_BPS, marketFeeBps) * 1e6),
    );
    fills.push({
      order,
      shares,
      usdc: (shares * adjusted) / 1_000_000n,
      price: Number(adjusted) / 1e6,
    });
    remaining -= shares;
  }
  return fills;
}

async function plan(input: TradeInput, owner: PublicKey) {
  marketId(input.market);
  rawAmount(input.amount);
  const c = await context(owner);
  const m = await onChainMarket(c, input.market);
  const d = describeMarket(m);
  if (!d.tradable) throw new PredictionError('Triad market is resolved, ended or not USDC', 409);
  const tolerance = input.slippageBps ?? 100;
  if (!Number.isInteger(tolerance) || tolerance < 0 || tolerance > 1000)
    throw new PredictionError('slippageBps must be 0–1000');
  const [book, customer, predictor] = await Promise.all([
    orderBook(c, Number(m.marketId)),
    c.client.customer.getCustomerById(CUSTOMER_ID),
    c.client.predictor.getPredictor(owner, CUSTOMER_ID),
  ]);
  // The owner pays fees and any new predictor's rent; an unfunded payer only fails in simulation.
  if ((await c.connection.getBalance(owner, 'confirmed')) < 2_000_000)
    throw new PredictionError(
      'Setup required: TRIAD_TEST_OWNER needs at least 0.002 SOL for fees',
      409,
    );
  const raw = rawAmount(input.amount),
    side = input.side as Side,
    levels = book[direction(side)];
  const fills =
    input.action === 'buy'
      ? matchBuy(levels.ask, raw, predictor.address, customer.marketFeeBps)
      : matchSell(levels.bid, raw, predictor.address, customer.marketFeeBps);
  if (!fills.length)
    throw new PredictionError(
      `No resting Triad ${input.action === 'buy' ? 'asks' : 'bids'} to fill against`,
      409,
    );
  const best = fills[0]!.price,
    worst = fills[fills.length - 1]!.price;
  if (
    input.action === 'buy'
      ? worst * 10000 > best * (10000 + tolerance)
      : worst * 10000 < best * (10000 - tolerance)
  )
    throw new PredictionError('Filling this size moves the price beyond slippageBps', 409);
  const shares = fills.reduce((s, f) => s + f.shares, 0n),
    usdc = fills.reduce((s, f) => s + f.usdc, 0n);
  // Never hand back a silently partial order: integer division may leave a few micro-units.
  const unfilled = input.action === 'buy' ? raw - usdc : raw - shares;
  if (unfilled > 10n)
    throw new PredictionError(
      `The Triad book fills only ${micro(input.action === 'buy' ? usdc : shares)} ${input.action === 'buy' ? 'USDC' : 'shares'} of this order`,
      409,
    );
  return { c, m, d, book, customer, predictor, fills, shares, usdc, raw, side };
}
function summary(p: Awaited<ReturnType<typeof plan>>, input: TradeInput) {
  return {
    venue: 'triad' as const,
    cluster: 'mainnet-beta' as const,
    market: input.market,
    side: input.side,
    action: input.action,
    amountInRaw: p.raw.toString(),
    inputUnit: input.action === 'buy' ? 'micro-USDC' : 'micro-shares',
    sharesRaw: p.shares.toString(),
    usdcRaw: p.usdc.toString(),
    averagePrice: Number(p.usdc) / Number(p.shares),
    fills: p.fills.map((f) => ({
      bookOrderId: f.order.id,
      sharesRaw: f.shares.toString(),
      usdcRaw: f.usdc.toString(),
      priceWithFee: f.price,
    })),
    unfilledRaw: (input.action === 'buy' ? p.raw - p.usdc : p.raw - p.shares).toString(),
    triadFee: {
      baseBps: SDK_BASE_FEE_BPS,
      customerBps: p.customer.marketFeeBps,
      note: 'Included in priceWithFee; prices ≥ $0.90 use Triad’s dynamic fee',
    },
    predictorBalanceUsdc: String(p.predictor.balance),
    settlement:
      'Proceeds and payouts credit the Triad predictor balance (customer 7); buys spend it first.',
    platformFee: platformFee(),
    observedAt: new Date().toISOString(),
  };
}
export async function quote(input: TradeInput) {
  const owner = address(walletKey(input.owner, 'TRIAD_TEST_OWNER'));
  return summary(await plan(input, owner), input);
}

async function compile(
  connection: Connection,
  owner: PublicKey,
  instructions: TransactionInstruction[],
) {
  const latest = await connection.getLatestBlockhash('confirmed');
  return new VersionedTransaction(
    new TransactionMessage({
      payerKey: owner,
      recentBlockhash: latest.blockhash,
      instructions,
    }).compileToV0Message(),
  );
}
export async function buildTrade(input: TradeInput) {
  const owner = address(walletKey(input.owner, 'TRIAD_TEST_OWNER'));
  const p = await plan(input, owner);
  const program = p.c.client.program,
    marketId = Number(p.m.marketId),
    predictorPda = sdk.getPredictorPDA(PROGRAM, owner, CUSTOMER_ID);
  const common = {
    predictor: predictorPda,
    central: sdk.getCentralPDA(PROGRAM),
    market: sdk.getMarketPDA(PROGRAM, marketId),
    orderBook: sdk.getOrderBookPDA(PROGRAM, marketId),
    customer: new PublicKey(p.customer.address),
  };
  const ixs: TransactionInstruction[] = [];
  if (input.action === 'buy') {
    const exists = await p.c.connection.getAccountInfo(predictorPda, 'confirmed');
    // Raw u64 balance from the account itself; the SDK's formatted balance is a float.
    const balance = exists
      ? BigInt((await program.account.predictor.fetch(predictorPda)).balance.toString())
      : 0n;
    if (!exists)
      ixs.push(
        await program.methods
          .createPredictor({ customerId: CUSTOMER_ID, refer: PublicKey.default })
          .accounts({ signer: owner, payer: owner } as never)
          .instruction(),
      );
    if (p.usdc > balance) {
      const ata = await p.c.connection.getParsedTokenAccountsByOwner(
        owner,
        { mint: USDC },
        'confirmed',
      );
      const wallet = ata.value.reduce(
        (sum, a) =>
          sum +
          BigInt(
            (a.account.data.parsed.info as { tokenAmount: { amount: string } }).tokenAmount.amount,
          ),
        0n,
      );
      if (wallet < p.usdc - balance)
        throw new PredictionError(
          `Needs ${micro(p.usdc - balance)} USDC deposited; the wallet holds ${micro(wallet)} USDC and the Triad balance ${micro(balance)}`,
          409,
        );
    }
    if (p.usdc > balance)
      ixs.push(
        await program.methods
          .deposit({ amount: new BN((p.usdc - balance).toString()), depositId: null })
          .accounts({
            signer: owner,
            predictor: predictorPda,
            customer: sdk.getCustomerPDA(PROGRAM, CUSTOMER_ID),
            predictorDeposit: null,
          } as never)
          .instruction(),
      );
  } else {
    const held = (await p.c.client.predictor.getUserOrders(owner, CUSTOMER_ID))
      .filter(
        (o) =>
          o.marketId === p.m.marketId &&
          o.orderDirection === direction(p.side) &&
          o.orderStatus === 'open',
      )
      .reduce((s, o) => s + BigInt(o.shares), 0n);
    if (p.raw > held)
      throw new PredictionError('Sell exceeds the owner’s Triad shares on that side', 409);
  }
  for (const f of p.fills) {
    const opposite = new PublicKey(f.order.authority);
    const accounts = {
      signer: owner,
      ...common,
      oppositePredictor: opposite,
      predictorOrder: sdk.getPredictorOrderPDA(
        PROGRAM,
        predictorPda,
        marketId,
        direction(p.side) as never,
      ),
    };
    ixs.push(
      input.action === 'buy'
        ? await program.methods
            .marketBidOrder({
              amount: new BN(f.usdc.toString()),
              marketId: new BN(marketId),
              orderDirection: encoded(p.side),
              bookOrderAskId: new BN(f.order.id),
              oppositeOrderDirection: encoded(p.side === 'yes' ? 'no' : 'yes'),
            } as never)
            .accounts({
              ...accounts,
              payer: owner,
              oppositePredictorOrder: sdk.getPredictorOrderPDA(
                PROGRAM,
                opposite,
                marketId,
                direction(p.side === 'yes' ? 'no' : 'yes') as never,
              ),
            } as never)
            .instruction()
        : await program.methods
            .marketAskOrder({
              shares: new BN(f.shares.toString()),
              orderDirection: encoded(p.side),
              bookOrderBidId: new BN(f.order.id),
            } as never)
            // The SDK pairs a sell with the bidder's order on the same direction.
            .accounts({
              ...accounts,
              oppositePredictorOrder: sdk.getPredictorOrderPDA(
                PROGRAM,
                opposite,
                marketId,
                direction(p.side) as never,
              ),
            } as never)
            .instruction(),
    );
  }
  const transaction = await compile(p.c.connection, owner, ixs);
  return {
    ...(await prepare(transaction, owner.toBase58(), 'TRIAD_RPC')),
    quote: summary(p, input),
  };
}

export async function positions(owner: string) {
  const wallet = address(walletKey(owner, 'TRIAD_TEST_OWNER'));
  const c = await context(wallet);
  const [predictor, orders] = await Promise.all([
    c.client.predictor.getPredictor(wallet, CUSTOMER_ID),
    c.client.predictor.getUserOrders(wallet, CUSTOMER_ID),
  ]);
  const held = orders.filter((o) => BigInt(o.shares) > 0n);
  const byId = new Map((await allMarkets()).map((m) => [m.marketId, m]));
  return {
    owner: wallet.toBase58(),
    customerId: CUSTOMER_ID,
    predictor: predictor.address,
    balanceUsdc: String(predictor.balance),
    data: held.map((o) => {
      const m = byId.get(o.marketId);
      const d = m ? describeMarket(m) : null;
      const side: Side = o.orderDirection === 'hype' ? 'yes' : 'no';
      return {
        venue: 'triad' as const,
        market: o.marketId,
        question: d?.question ?? null,
        side,
        status: o.orderStatus,
        sharesRaw: o.shares,
        shares: micro(o.shares),
        entryPrice: microToUsd(o.price),
        markCents: d ? (side === 'yes' ? d.yesCents : d.noCents) : null,
        resolved: d?.resolved ?? null,
        claimable:
          !!d && d.resolved && d.payoutAllowed && d.winner === side && o.orderStatus === 'open',
      };
    }),
  };
}

export async function buildClaim(input: { owner: string; market: string }) {
  const owner = address(walletKey(input.owner, 'TRIAD_TEST_OWNER'));
  marketId(input.market);
  const c = await context(owner);
  const m = await onChainMarket(c, input.market);
  const d = describeMarket(m);
  if (!d.resolved || !d.payoutAllowed || (d.winner !== 'yes' && d.winner !== 'no'))
    throw new PredictionError('Triad market is not resolved with payouts allowed', 409);
  const winner = d.winner;
  const orders = (await c.client.predictor.getUserOrders(owner, CUSTOMER_ID)).filter(
    (o) =>
      o.marketId === m.marketId && o.orderDirection === direction(winner) && BigInt(o.shares) > 0n,
  );
  if (!orders.length)
    throw new PredictionError('Owner holds no winning Triad shares in this market', 409);
  const predictorPda = sdk.getPredictorPDA(PROGRAM, owner, CUSTOMER_ID),
    marketIdNum = Number(m.marketId);
  const ix = await c.client.program.methods
    .payoutOrder()
    .accounts({
      signer: owner,
      market: sdk.getMarketPDA(PROGRAM, marketIdNum),
      predictor: predictorPda,
      customer: sdk.getCustomerPDA(PROGRAM, CUSTOMER_ID),
      central: sdk.getCentralPDA(PROGRAM),
      predictorOrder: sdk.getPredictorOrderPDA(
        PROGRAM,
        predictorPda,
        marketIdNum,
        direction(winner) as never,
      ),
    } as never)
    .instruction();
  return {
    ...(await prepare(await compile(c.connection, owner, [ix]), owner.toBase58(), 'TRIAD_RPC')),
    market: input.market,
    claimFeeRaw: String(m.payoutFee),
    settlement: 'Payout credits the Triad predictor balance (customer 7)',
  };
}
