/**
 * Prediction prices.
 *
 * `MICRO_USD`, `jupiterCents` and `jupiterUsd` are copied from the Expo app's `src/trade/jupiterPrices.ts` (2026-11-13),
 * unchanged in behaviour: Jupiter quotes `buyYesPriceUsd` and the rest in micro-USD ("850000 is $0.85"), the server
 * passes them through as they came, and a contract pays at most $1, so anything outside 0-1 USD is treated as missing
 * rather than shown wrong. pm-AMM markets (`/predict/pmamm/markets`) already answer in cents.
 */

/** One USD in Jupiter's price units. */
export const MICRO_USD = 1_000_000;

/** A Jupiter prediction price in cents, or null when it is not a price a $1 contract can have. */
export function jupiterCents(micro: number | null | undefined): number | null {
  if (micro == null || !Number.isFinite(micro) || micro < 0 || micro > MICRO_USD) return null;
  return micro / 10_000;
}

/** The same price in USD. */
export function jupiterUsd(micro: number | null | undefined): number | null {
  const cents = jupiterCents(micro);
  return cents == null ? null : cents / 100;
}

/** "65¢", "0.5¢", or a dash for no price. */
export function cents(c: number | null | undefined): string {
  if (c == null || !Number.isFinite(c)) return "—";
  return `${c >= 10 ? Math.round(c) : Number(c.toFixed(1))}¢`;
}

/** The implied probability of a Yes price in cents, as a whole percent. */
export function impliedPct(yesCents: number | null | undefined): number | null {
  if (yesCents == null || !Number.isFinite(yesCents)) return null;
  return Math.max(0, Math.min(100, Math.round(yesCents)));
}
