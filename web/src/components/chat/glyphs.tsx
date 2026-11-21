/**
 * The few glyphs the chats screen needs that the app's icon set has no drawing for (2026-11-21): the emoji key, the
 * sticker key, the paperclip, the paper plane and the pencil, in the same 24-unit, 1.6-stroke line style as `Icon`.
 */
import type { SVGProps } from "react";

const PATHS = {
  smile: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01",
  sticker: "M14.5 21H8a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v6.5M14.5 21 21 14.5M14.5 21v-3.5a3 3 0 0 1 3-3H21M8.5 9.5h.01M15.5 9.5h.01M8.5 14a4 4 0 0 0 4 1.5",
  clip: "m20.5 11.5-8.3 8.3a5.3 5.3 0 0 1-7.5-7.5l8.4-8.4a3.5 3.5 0 0 1 5 5l-8.4 8.4a1.8 1.8 0 0 1-2.5-2.5l7.7-7.7",
  plane: "M4.5 12 3 4.5 21 12 3 19.5zM4.5 12H11",
  pencil: "M4 20h4L19.5 8.5a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.5l4 4",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.5M12 7.5h.01",
  trade: "M4 17l5-5 4 4 7-8M15 8h5v5",
  door: "M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l-4-4 4-4M6 12h10",
} as const;

export type GlyphName = keyof typeof PATHS;

export function Glyph({ name, size = 20, strokeWidth = 1.6, ...rest }: { name: GlyphName; size?: number; strokeWidth?: number } & Omit<SVGProps<SVGSVGElement>, "name">) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...rest}>
      <path d={PATHS[name]} />
    </svg>
  );
}
