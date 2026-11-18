/**
 * The real logos of the venues, chains and data sources XORR trades on and reads from (2026-11-19, the phone's
 * src/ui/VenueLogo.tsx): each project's own mark, from DefiLlama's protocol and chain icons and Triad's own touch icon,
 * at 128px in public/logos. A venue without a known logo shows its initial on the raised grey, never another mark.
 */
import { cx } from "./ui";

const LOGOS = new Set([
  "solana",
  "jupiter",
  "jupperps",
  "phoenix",
  "pacifica",
  "adrena",
  "velocity",
  "bullet",
  "bulk",
  "gmtrade",
  "triad",
  "world",
  "pumpfun",
  "pumpswap",
  "raydium",
  "meteora",
  "orca",
  "geckoterminal",
  "pyth",
  "hyperliquid",
  "xstocks",
  "backed",
  "jito",
  "circle",
]);

/** The ids and names the app uses, onto a logo file. */
const ALIASES: Record<string, string> = {
  "jupiter-perps": "jupperps",
  jupiterperps: "jupperps",
  "jupiter perps": "jupperps",
  jup: "jupiter",
  pump: "pumpfun",
  "pump.fun": "pumpfun",
  gecko: "geckoterminal",
  "pyth-network": "pyth",
  usdc: "circle",
  sol: "solana",
  "phoenix perps": "phoenix",
};

export function venueLogoKey(venue: string | null | undefined): string | null {
  if (!venue) return null;
  const k = venue.trim().toLowerCase();
  if (LOGOS.has(k)) return k;
  return ALIASES[k] ?? null;
}

export function VenueLogo({ venue, size = 16, round = false, className }: { venue: string; size?: number; round?: boolean; className?: string }) {
  const key = venueLogoKey(venue);
  const radius = round ? "9999px" : `${Math.round(size * 0.28)}px`;
  if (key) {
    return (
      <img
        src={`/logos/${key}.png`}
        alt=""
        width={size}
        height={size}
        className={cx("shrink-0", className)}
        style={{ width: size, height: size, borderRadius: radius }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cx("inline-flex shrink-0 items-center justify-center bg-raise font-semibold text-mute", className)}
      style={{ width: size, height: size, borderRadius: radius, fontSize: Math.max(8, Math.round(size * 0.45)) }}
    >
      {venue.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Several venues as overlapping round logos, with the count beyond `max`. */
export function VenueStack({ venues, size = 16, max = 4 }: { venues: readonly string[]; size?: number; max?: number }) {
  const shown = venues.slice(0, max);
  const more = venues.length - shown.length;
  return (
    <span className="inline-flex items-center" aria-label={`${venues.length} venues`} title={venues.join(", ")}>
      {shown.map((v, i) => (
        <span key={v} className="rounded-full ring-[1.5px] ring-bg" style={{ marginLeft: i === 0 ? 0 : -Math.round(size * 0.3) }}>
          <VenueLogo venue={v} size={size} round />
        </span>
      ))}
      {more > 0 && <span className="ml-1 text-[11px] text-mute">+{more}</span>}
    </span>
  );
}

/** A venue as its logo and its name. */
export function VenueName({ venue, name, size = 14, className }: { venue: string; name?: string; size?: number; className?: string }) {
  return (
    <span className={cx("inline-flex min-w-0 items-center gap-1.5", className)}>
      <VenueLogo venue={venue} size={size} />
      <span className="truncate">{name ?? venue}</span>
    </span>
  );
}
