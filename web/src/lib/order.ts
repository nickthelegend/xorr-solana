/**
 * The body of `POST /trade/prepare` for one ticket, built and checked before it is sent. Pure (order.test.ts).
 *
 * Mirrors the executor's own schema (`server/src/routes/trade.ts` `orderInput`): an amount is a plain decimal string
 * greater than zero; a meme sale is a percent of the holding (25, 50 or 100); a perp names its venue and leverage.
 * The executor re-checks all of it; this only stops a ticket that is certain to be refused.
 */

export type TicketKind = "memes" | "stocks" | "perps";
export type Side = "buy" | "sell";

export type Ticket = {
  kind: TicketKind;
  market: string;
  side: Side;
  amount: string;
  slippageBps: number;
  percent?: 25 | 50 | 100;
  venue?: string;
  leverage?: number;
};

const DECIMAL = /^\d{1,12}(?:\.\d{1,9})?$/;

/** What the amount is counted in, as the executor reads it. */
export function amountUnit(kind: TicketKind, side: Side, symbol: string): string {
  if (kind === "memes") return side === "buy" ? "SOL" : "%";
  if (kind === "stocks") return side === "buy" ? "USDC" : symbol;
  return "USDC";
}

/** Quick amounts for the chips under the amount field. */
export function quickAmounts(kind: TicketKind, side: Side): string[] {
  if (kind === "memes") return side === "buy" ? ["0.01", "0.1", "1", "10"] : ["25", "50", "100"];
  if (kind === "perps") return ["5", "25", "100", "250"];
  return side === "buy" ? ["10", "50", "100", "500"] : ["0.01", "0.1", "1", "10"];
}

export function buildOrder(t: Ticket): { ok: true; order: Record<string, unknown> } | { ok: false; reason: string } {
  if (!t.market) return { ok: false, reason: "No market selected." };
  if (!Number.isInteger(t.slippageBps) || t.slippageBps < 0 || t.slippageBps > 1000)
    return { ok: false, reason: "Slippage must be between 0% and 10%." };
  const base = { kind: t.kind, market: t.market, slippageBps: t.slippageBps };

  if (t.kind === "memes" && t.side === "sell") {
    if (t.percent !== 25 && t.percent !== 50 && t.percent !== 100)
      return { ok: false, reason: "Sell 25%, 50% or 100% of your holding." };
    return { ok: true, order: { ...base, action: "sell", amount: String(t.percent), percent: t.percent } };
  }

  const amount = t.amount.trim();
  if (!amount) return { ok: false, reason: "Enter an amount." };
  if (!DECIMAL.test(amount) || !(Number(amount) > 0)) return { ok: false, reason: "Enter an amount greater than zero." };

  if (t.kind === "perps") {
    if (!t.venue) return { ok: false, reason: "Choose a venue." };
    const lev = t.leverage ?? 1;
    if (!Number.isFinite(lev) || lev < 1) return { ok: false, reason: "Leverage must be at least 1×." };
    return {
      ok: true,
      order: { ...base, action: t.side === "buy" ? "long" : "short", amount, venue: t.venue, leverage: lev },
    };
  }
  if (t.kind === "stocks" && t.side === "buy" && !/^\d+(?:\.\d{1,6})?$/.test(amount))
    return { ok: false, reason: "USDC supports at most six decimals." };
  return { ok: true, order: { ...base, action: t.side, amount } };
}
