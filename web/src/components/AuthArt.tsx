import { THEME } from "@/lib/theme";
/**
 * The sign-in backdrop: XORR's own art, drawn here. Soft lavender light fields, a fine grid, and the mark (2026-11-19)
 * echoed huge behind the card: its lavender falling stroke, the white rising stroke over it, and the orbiting point.
 */
export function AuthArt() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(60% 55% at 18% 22%, rgb(171 159 242 / 0.22), transparent 70%), radial-gradient(50% 50% at 86% 82%, rgb(171 159 242 / 0.14), transparent 70%), radial-gradient(40% 40% at 70% 10%, rgb(183 166 255 / 0.14), transparent 70%), #000000",
        }}
      />
      <div
        className="absolute inset-0 opacity-[0.22]"
        style={{
          backgroundImage:
            "linear-gradient(rgb(255 255 255 / 0.05) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.05) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
          maskImage: "radial-gradient(70% 60% at 50% 50%, black, transparent)",
        }}
      />
      <svg className="absolute left-1/2 top-1/2 h-[140vmax] w-[140vmax] -translate-x-1/2 -translate-y-1/2 opacity-[0.16]" viewBox="0 0 100 100">
        <defs>
          <linearGradient id="bar" x1="0" x2="1">
            <stop offset="0" stopColor={THEME.accent} stopOpacity="0" />
            <stop offset="0.5" stopColor={THEME.accent} />
            <stop offset="1" stopColor={THEME.second} stopOpacity="0" />
          </linearGradient>
        </defs>
        <g fill="none" strokeLinecap="round">
          <path d="M14 16 L86 88" stroke="url(#bar)" strokeWidth="0.5" />
          <path d="M14 88 L86 16" stroke={THEME.ink} strokeOpacity="0.5" strokeWidth="0.35" />
        </g>
        <circle cx="92" cy="9" r="1.1" fill={THEME.lavender} />
      </svg>
    </div>
  );
}
