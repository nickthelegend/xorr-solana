import { THEME } from "@/lib/theme";
/**
 * The sign-in backdrop: XORR's own art, drawn here. Two soft light fields in the brand's cobalt and mint, a fine grid,
 * and the mark's cross-shaped gap echoed as four long bars converging behind the card.
 */
export function AuthArt() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(60% 55% at 18% 22%, rgb(171 159 242 / 0.22), transparent 70%), radial-gradient(50% 50% at 86% 82%, rgb(13 216 126 / 0.18), transparent 70%), radial-gradient(40% 40% at 70% 10%, rgb(183 166 255 / 0.14), transparent 70%), #000000",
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
        <g stroke="url(#bar)" strokeWidth="0.35" fill="none">
          <path d="M8 8 L47 47" />
          <path d="M92 8 L53 47" />
          <path d="M8 92 L47 53" />
          <path d="M92 92 L53 53" />
        </g>
        <circle cx="62" cy="62" r="0.9" fill="#0dd87e" />
      </svg>
    </div>
  );
}
