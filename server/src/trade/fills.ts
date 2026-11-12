/**
 * Trade history (2026-11-13): every order the app sent that the chain confirmed, with what it actually filled at.
 *
 * Until now a confirmed trade lived only in the in-memory order map for ten minutes (`orders.ts`), so the app had no
 * history of its own trades at all: the terminal's History tab showed the agent's audit trail, and a person who bought
 * NVDAx yesterday could not see the price they paid. This keeps one row per confirmed signature.
 *
 * What a row knows comes from two places, each the authority on its half. The order — kind, market, venue, side, the
 * amount asked — is what the person reviewed and signed. The fill — units received or sold, the price per unit and the
 * network fee — is read back from the confirmed transaction's own balance changes, never from the quote: a quote is
 * what the venue expected, the transaction is what happened. A venue whose fill cannot be read off balances (a perp
 * position, a prediction share) keeps those columns null, and the receipt says so rather than showing the quote.
 */
import type { Connection } from '@solana/web3.js';
import { query, one } from '../db/index.js';
import { log } from '../http/request-id.js';
import type { TradeReceipt } from './sender.js';

export const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const LAMPORTS = 1_000_000_000;

/** What the person asked for, kept with the prepared order until it confirms. */
export type FillOrder = {
  kind: 'stocks' | 'memes' | 'perps' | 'predict';
  market: string;
  venue: string;
  side: string;
  amount: string;
  amountUnit: string;
  leverage?: number;
  /** The token the order buys or sells, for reading its balance change: an xStock's or a meme's mint. */
  mint?: string;
};

/** The balance changes in a confirmed transaction that matter to a fill, for one owner. */
type TokenBalance = {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: { amount: string; decimals: number };
};
export type ConfirmedMeta = {
  fee: number;
  preBalances: number[];
  postBalances: number[];
  preTokenBalances?: TokenBalance[] | null;
  postTokenBalances?: TokenBalance[] | null;
};

export type Executed = {
  units: number | null;
  price: number | null;
  priceUnit: 'USD' | 'SOL' | null;
  notional: number | null;
  notionalUnit: 'USD' | 'SOL' | null;
  networkFeeLamports: number;
};

/** Net change of each mint the owner holds across the transaction, in whole units. */
export function tokenDeltas(meta: ConfirmedMeta, owner: string): Map<string, number> {
  const net = new Map<string, number>();
  const add = (b: TokenBalance, sign: 1 | -1) => {
    if (b.owner !== owner) return;
    const v = (Number(b.uiTokenAmount.amount) / 10 ** b.uiTokenAmount.decimals) * sign;
    net.set(b.mint, (net.get(b.mint) ?? 0) + v);
  };
  for (const b of meta.postTokenBalances ?? []) add(b, 1);
  for (const b of meta.preTokenBalances ?? []) add(b, -1);
  return net;
}

/**
 * Lamports the owner paid or received apart from the network fee and the rent of token accounts the transaction
 * opened for them — a first buy of a meme opens its token account, and that rent is a deposit, not part of the price.
 */
export function solSpent(meta: ConfirmedMeta, owner: string): number {
  const payer = (meta.postBalances[0] ?? 0) - (meta.preBalances[0] ?? 0) + meta.fee;
  const pre = new Set((meta.preTokenBalances ?? []).map((b) => b.accountIndex));
  let rent = 0;
  for (const b of meta.postTokenBalances ?? []) {
    if (b.owner !== owner || pre.has(b.accountIndex)) continue;
    if ((meta.preBalances[b.accountIndex] ?? 0) === 0) rent += meta.postBalances[b.accountIndex] ?? 0;
  }
  return -(payer + rent) / LAMPORTS;
}

/**
 * Units, price and notional as the transaction settled them, for the kinds whose fill is a balance change. A stock
 * trades against USDC, so its price is USDC per share; a meme trades against SOL, so its price is SOL per token.
 * Anything that does not add up — no change in the token, or a change the wrong way for the side — reads as unknown.
 */
export function executed(order: FillOrder, meta: ConfirmedMeta, owner: string): Executed {
  const out: Executed = {
    units: null,
    price: null,
    priceUnit: null,
    notional: null,
    notionalUnit: null,
    networkFeeLamports: meta.fee,
  };
  const deltas = tokenDeltas(meta, owner);
  const buy = order.side === 'buy';
  if (order.kind === 'stocks' && order.mint) {
    const units = deltas.get(order.mint) ?? 0;
    const usd = deltas.get(USDC) ?? 0;
    if (buy ? units > 0 && usd < 0 : units < 0 && usd > 0) {
      out.units = Math.abs(units);
      out.notional = Math.abs(usd);
      out.notionalUnit = 'USD';
      out.price = out.notional / out.units;
      out.priceUnit = 'USD';
    }
  } else if (order.kind === 'memes' && order.mint) {
    const units = deltas.get(order.mint) ?? 0;
    const sol = solSpent(meta, owner);
    if (buy ? units > 0 && sol > 0 : units < 0 && sol < 0) {
      out.units = Math.abs(units);
      out.notional = Math.abs(sol);
      out.notionalUnit = 'SOL';
      out.price = out.notional / out.units;
      out.priceUnit = 'SOL';
    }
  } else if (order.kind === 'predict' || order.kind === 'perps') {
    // The USDC that left or reached the wallet is real; what it bought is a venue's own account, not a balance here.
    const usd = deltas.get(USDC);
    if (usd) {
      out.notional = Math.abs(usd);
      out.notionalUnit = 'USD';
    }
  }
  return out;
}

/** The confirmed transaction's meta, waiting briefly for an RPC that has not indexed it yet. */
async function confirmedMeta(conn: Connection, signature: string): Promise<ConfirmedMeta | null> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const tx = await conn
      .getTransaction(signature, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 })
      .catch(() => null);
    if (tx?.meta) return tx.meta as unknown as ConfirmedMeta;
    await new Promise((r) => setTimeout(r, 1_500));
  }
  return null;
}

/** Book a confirmed order. The row is written first; the executed figures follow when the transaction can be read. */
export async function recordFill(
  owner: string,
  order: FillOrder,
  receipt: Pick<TradeReceipt, 'signature' | 'slot' | 'landedAt' | 'fee'>,
  conn?: Connection,
): Promise<void> {
  await query(
    `INSERT INTO trade_fills (signature, wallet, kind, market, venue, side, amount, amount_unit, leverage,
                              xorr_fee_bps, xorr_fee_display, slot, landed_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     ON CONFLICT (signature) DO NOTHING`,
    [
      receipt.signature,
      owner,
      order.kind,
      order.market,
      order.venue,
      order.side,
      order.amount,
      order.amountUnit,
      order.leverage ?? null,
      receipt.fee.reason === 'applied' ? receipt.fee.bps : 0,
      receipt.fee.reason === 'applied' ? receipt.fee.display : null,
      receipt.slot,
      receipt.landedAt,
    ],
  );
  if (!conn) return;
  const meta = await confirmedMeta(conn, receipt.signature);
  if (!meta) {
    log.warn(`[fills] ${receipt.signature} confirmed but its transaction could not be read; fill left unpriced`);
    return;
  }
  await applyExecuted(receipt.signature, executed(order, meta, owner));
}

export async function applyExecuted(signature: string, e: Executed): Promise<void> {
  await query(
    `UPDATE trade_fills SET units = $2, price = $3, price_unit = $4, notional = $5, notional_unit = $6,
            network_fee_lamports = $7 WHERE signature = $1`,
    [signature, e.units, e.price, e.priceUnit, e.notional, e.notionalUnit, e.networkFeeLamports],
  );
}

type FillRow = {
  signature: string;
  wallet: string;
  kind: FillOrder['kind'];
  market: string;
  venue: string;
  side: string;
  amount: string;
  amount_unit: string;
  leverage: string | null;
  price: string | null;
  price_unit: 'USD' | 'SOL' | null;
  units: string | null;
  notional: string | null;
  notional_unit: 'USD' | 'SOL' | null;
  xorr_fee_bps: number;
  xorr_fee_display: string | null;
  network_fee_lamports: string | null;
  slot: string;
  landed_at: Date;
};

const num = (v: string | null) => (v == null ? null : Number(v));

export function toFill(r: FillRow) {
  return {
    signature: r.signature,
    kind: r.kind,
    market: r.market,
    venue: r.venue,
    side: r.side,
    amount: r.amount,
    amountUnit: r.amount_unit,
    leverage: num(r.leverage),
    units: num(r.units),
    price: num(r.price),
    priceUnit: r.price_unit,
    notional: num(r.notional),
    notionalUnit: r.notional_unit,
    xorrFee: r.xorr_fee_bps ? { bps: r.xorr_fee_bps, display: r.xorr_fee_display } : null,
    networkFeeSol: r.network_fee_lamports == null ? null : Number(r.network_fee_lamports) / LAMPORTS,
    slot: Number(r.slot),
    landedAt: r.landed_at.toISOString(),
    solscan: `https://solscan.io/tx/${r.signature}`,
  };
}
export type Fill = ReturnType<typeof toFill>;

export async function listFills(owner: string, limit = 100, before?: string): Promise<Fill[]> {
  const rows = await query<FillRow>(
    `SELECT * FROM trade_fills WHERE wallet = $1 ${before ? 'AND landed_at < $3' : ''}
      ORDER BY landed_at DESC, signature LIMIT $2`,
    before ? [owner, limit, before] : [owner, limit],
  );
  return rows.map(toFill);
}

export async function getFill(owner: string, signature: string): Promise<Fill | null> {
  const row = await one<FillRow>(`SELECT * FROM trade_fills WHERE wallet = $1 AND signature = $2`, [owner, signature]);
  return row ? toFill(row) : null;
}

export async function countFills(owner: string): Promise<number> {
  const row = await one<{ n: number }>(`SELECT count(*)::int AS n FROM trade_fills WHERE wallet = $1`, [owner]);
  return row?.n ?? 0;
}

const CSV_COLUMNS = [
  'landed_at', 'kind', 'market', 'venue', 'side', 'amount', 'amount_unit', 'leverage', 'units', 'price', 'price_unit',
  'notional', 'notional_unit', 'xorr_fee_bps', 'network_fee_sol', 'slot', 'signature', 'solscan',
] as const;

/** A field as CSV: quoted when it holds a comma, a quote or a newline; a leading formula character is neutralised. */
function cell(v: unknown): string {
  if (v == null) return '';
  let s = String(v);
  if (/^[=+\-@]/.test(s) && !/^-?\d/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function fillsToCsv(fills: Fill[]): string {
  const rows = fills.map((f) =>
    [
      f.landedAt, f.kind, f.market, f.venue, f.side, f.amount, f.amountUnit, f.leverage, f.units, f.price, f.priceUnit,
      f.notional, f.notionalUnit, f.xorrFee?.bps ?? 0, f.networkFeeSol, f.slot, f.signature, f.solscan,
    ]
      .map(cell)
      .join(','),
  );
  return [CSV_COLUMNS.join(','), ...rows].join('\n') + '\n';
}
