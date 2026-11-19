import type { StrategyListing } from "@/lib/live-types";

export const VERDICT_ART: Record<string, { src: string; label: string }> = {
  robust: { src: "/art/icons/verdict-robust.png", label: "Robust" },
  fragile: { src: "/art/icons/verdict-fragile.png", label: "Fragile" },
  "likely luck": { src: "/art/icons/verdict-luck.png", label: "Likely luck" },
};

/** A signed percentage, green above zero and red below: the one place colour means money. */
export function pct(n: number | null | undefined, digits = 2): { text: string; tone: string } {
  if (n === null || n === undefined || !Number.isFinite(n)) return { text: "—", tone: "text-ink/40" };
  const text = `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(digits)}%`;
  return { text, tone: n > 0 ? "text-up" : n < 0 ? "text-down" : "text-ink/70" };
}

export function priceLabel(p: StrategyListing["price"]): string {
  return p.kind === "monthly" ? `${p.usdc.toLocaleString("en-US")} USDC a month` : `${p.pctOfProfit}% of profit`;
}

export function daysLive(d: number | undefined | null): string {
  if (d === null || d === undefined || !Number.isFinite(d)) return "—";
  if (d < 1) return "Under a day live";
  const n = Math.floor(d);
  return `${n} day${n === 1 ? "" : "s"} live`;
}

export const TIMEFRAME: Record<string, string> = { "1h": "1h bars", "4h": "4h bars", "1d": "Daily bars" };
