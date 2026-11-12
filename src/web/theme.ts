/**
 * The desktop web app's own scale (2026-11-13).
 *
 * The phone's type and spacing are sized for a thumb at arm's length: 14.5pt rows, 44pt targets, one column. A desktop
 * terminal is read at a desk with a pointer, and the category leaders (Hyperliquid, Binance, Polymarket) put three to
 * four times as much on one screen. So the desktop gets a tighter scale of its own, drawn from the same faces and the
 * same palette: every colour below is a token from `src/ui/tokens.ts` or a token at an opacity, never a new hue.
 */
import type { TextStyle } from 'react-native';
import { alpha, colors, familyFor } from '@/ui';

/** One role in the desktop type scale. Tabular figures everywhere: columns of prices must line up. */
type Role = Pick<
  TextStyle,
  'fontFamily' | 'fontWeight' | 'fontSize' | 'lineHeight' | 'letterSpacing' | 'textTransform'
>;

const r = (
  weight: '400' | '500' | '600' | '700',
  fontSize: number,
  lineHeight: number,
  letterSpacing = 0,
  caps = false,
): Role => ({
  fontFamily: familyFor(weight),
  fontWeight: weight,
  fontSize,
  lineHeight,
  letterSpacing,
  ...(caps ? { textTransform: 'uppercase' as const } : null),
});

/**
 * Display numbers for the one figure a page is about (the balance, the mark price); titles for pages and panels; a
 * 13px body; 11px labels in caps for table heads, as trading terminals set them.
 */
export const wtype = Object.freeze({
  display: r('700', 34, 38, -0.9),
  price: r('700', 24, 28, -0.4),
  title: r('700', 20, 24, -0.2),
  h2: r('600', 14, 18, 0),
  body: r('500', 13, 18, 0),
  bodyStrong: r('600', 13, 18, 0),
  small: r('400', 12, 16, 0),
  smallStrong: r('600', 12, 16, 0),
  micro: r('500', 11, 14, 0),
  label: r('600', 10.5, 13, 0.7, true),
  num: r('600', 12.5, 16, 0),
  numLg: r('700', 16, 20, -0.2),
  nav: r('600', 13, 16, 0),
});
export type WRole = keyof typeof wtype;

/** A 4px grid, tighter at the bottom than the phone's: dense rows, then panel gutters. */
export const wspace = Object.freeze({ x1: 4, x2: 8, x3: 12, x4: 16, x5: 20, x6: 24, x8: 32 });

export const wsize = Object.freeze({
  /** The expanded and collapsed sidebar. */
  sidebar: 228,
  sidebarCollapsed: 64,
  topbar: 56,
  /** A dense table row, and the comfortable one. */
  row: 34,
  rowLg: 44,
  /** A control: tab, input, button. Pointer targets, not thumb targets. */
  control: 32,
  controlSm: 26,
  /** The docked agent panel. */
  agentDock: 400,
});

export const wradius = Object.freeze({ panel: 12, control: 8, chip: 6, full: 999 });

/**
 * The desktop's surfaces and states. The sidebar sits on the brand night; panels are the app's surface with the 1px
 * card border; hover is a 4% white wash; the focus ring is the brand lavender, which no price ever uses, so a ring can
 * never be mistaken for a move.
 */
export const wcolor = Object.freeze({
  page: colors.bg,
  rail: colors.brandNight,
  panel: colors.surface,
  panelRaised: colors.surfaceAlt,
  border: colors.cardBorder,
  borderStrong: colors.ghostBorder,
  hover: alpha(colors.ink, 0.04),
  hoverStrong: alpha(colors.ink, 0.07),
  selected: alpha(colors.ink, 0.08),
  focus: colors.brandLavender,
  brand: colors.brandLavender,
  brandSoft: alpha(colors.brandLavender, 0.12),
  live: colors.brandMint,
  liveSoft: alpha(colors.brandMint, 0.12),
  scrim: alpha(colors.bg, 0.6),
  accentSoft: alpha(colors.accent, 0.14),
});
