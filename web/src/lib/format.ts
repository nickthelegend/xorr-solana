/**
 * Number and time formatting for the terminal's dense tables. Pure, so it is unit-tested (format.test.ts).
 *
 * Compact money follows the terminal convention of lowercase suffixes ("$2.16m", "$64.77k"). A missing value is always
 * an em dash, never a zero: a market the feed did not price has no price, not a price of nothing.
 */

export const DASH = "—";

function finite(n: number | null | undefined): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

/** "$2.16m", "$653.54k", "$979.11", "$1.20b". */
export function compactUsd(n: number | null | undefined): string {
  if (!finite(n)) return DASH;
  const sign = n < 0 ? "-" : "";
  const a = Math.abs(n);
  if (a >= 1e12) return `${sign}$${(a / 1e12).toFixed(2)}t`;
  if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(2)}b`;
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(2)}m`;
  if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(2)}k`;
  return `${sign}$${a.toFixed(2)}`;
}

/** A plain count, compact: "8.61k", "330", "1.20m". */
export function compactNumber(n: number | null | undefined): string {
  if (!finite(n)) return DASH;
  const a = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (a >= 1e9) return `${sign}${(a / 1e9).toFixed(2)}b`;
  if (a >= 1e6) return `${sign}${(a / 1e6).toFixed(2)}m`;
  if (a >= 1e3) return `${sign}${(a / 1e3).toFixed(2)}k`;
  return `${sign}${Math.round(a)}`;
}

const SUBSCRIPT = ["₀", "₁", "₂", "₃", "₄", "₅", "₆", "₇", "₈", "₉"];

/**
 * A token price at whatever size it is. Below $0.001 the run of zeros after the point is written as a subscript count,
 * the way memecoin terminals do: 0.000002192 reads "$0.0₅2192" (five zeros, then the digits).
 */
export function price(n: number | null | undefined): string {
  if (!finite(n)) return DASH;
  if (n === 0) return "$0";
  const a = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (a >= 1000) return `${sign}$${a.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  if (a >= 1) return `${sign}$${a.toFixed(a >= 10 ? 2 : 3)}`;
  if (a >= 0.001) return `${sign}$${a.toFixed(4)}`;
  const zeros = Math.ceil(-Math.log10(a)) - 1;
  const digits = Math.floor(a * 10 ** (zeros + 4) + 1e-6)
    .toString()
    .slice(0, 4)
    .replace(/0+$/, "");
  const sub = String(zeros)
    .split("")
    .map((d) => SUBSCRIPT[Number(d)])
    .join("");
  return `${sign}$0.0${sub}${digits || "0"}`;
}

/** "+128.64%", "-1.52%", "0.00%". */
export function pct(n: number | null | undefined, digits = 2): string {
  if (!finite(n)) return DASH;
  const s = Math.abs(n).toFixed(digits);
  if (Number(s) === 0) return `${(0).toFixed(digits)}%`;
  return `${n > 0 ? "+" : "-"}${s}%`;
}

/** "up" for a gain, "down" for a loss, "flat" otherwise; the class a coloured figure takes. */
export function tone(n: number | null | undefined): "up" | "down" | "flat" {
  if (!finite(n) || n === 0) return "flat";
  return n > 0 ? "up" : "down";
}

/** How old something is, in the terminal's shorthand: "0s", "45s", "17m", "4h", "18d", "3mo", "2y". */
export function age(iso: string | number | null | undefined, now = Date.now()): string {
  if (iso == null) return DASH;
  const t = typeof iso === "number" ? iso : Date.parse(iso);
  if (!Number.isFinite(t)) return DASH;
  return duration(now - t);
}

/** A span of time in the same shorthand; negative spans read as zero. */
export function duration(ms: number): string {
  if (!Number.isFinite(ms)) return DASH;
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d`;
  const mo = Math.floor(d / 30);
  if (mo < 12) return `${mo}mo`;
  return `${Math.floor(d / 365)}y`;
}

/** "J8Do…csoS": the first and last four characters of an address or signature. */
export function shortAddress(a: string | null | undefined, keep = 4): string {
  if (!a) return DASH;
  if (a.length <= keep * 2 + 1) return a;
  return `${a.slice(0, keep)}…${a.slice(-keep)}`;
}

/** A signed USD amount for P&L: "+$1.64", "-$0.01", "$0.00". */
export function signedUsd(n: number | null | undefined): string {
  if (!finite(n)) return DASH;
  const a = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (Number(Math.abs(n).toFixed(2)) === 0) return "$0.00";
  return `${n > 0 ? "+" : "-"}$${a}`;
}

/** Full USD with cents, for balances and tiles: "$1,234.56". */
export function usd(n: number | null | undefined): string {
  if (!finite(n)) return DASH;
  return `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Token units with as many decimals as they need, up to `max`: "0.5", "1,250", "0.000123". */
export function units(n: number | null | undefined, max = 6): string {
  if (!finite(n)) return DASH;
  return n.toLocaleString("en-US", { maximumFractionDigits: n !== 0 && Math.abs(n) < 1 ? max : Math.min(max, 4) });
}
