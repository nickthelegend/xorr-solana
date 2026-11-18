/**
 * The chat's rooms: black, and light.
 *
 * Everything else in the app is true black (`src/ui/tokens.ts`). The conversation was drawn from the reference chosen
 * for it — a lavender ground, white message cards, glass controls and one iridescent orb — and Messages now also comes in
 * black, the app's own ground, with the same glass, the same accent and the same orbs (2026-09-16). Which one shows is a
 * preference on the device (`chatTheme.ts`); black unless light was chosen.
 *
 * Each room is its own palette rather than overrides scattered through the screens, so a room can be read — and changed —
 * in one place. `chat` is the palette in use: the drawer swaps it in place when the theme changes (`applyChatTheme`) and
 * redraws what it holds, so every `chat.x` read while drawing follows it. Nothing reads it at import time.
 *
 * Green and red keep their one meaning in both — profit and loss, a fill and a stop — deepened against white, lifted
 * against black.
 */
import { familyFor } from '@/ui';

export type ChatThemeName = 'black' | 'light';

const light = {
  groundTop: '#F6F4FD',
  groundMid: '#EEEBF9',
  groundBottom: '#E4E0F3',
  heading: '#3B2E52',
  /** What is written on `heading` when it is a fill — the initial in your avatar. */
  onHeading: '#FFFFFF',
  ink: '#2D2540',
  inkSoft: '#524868',
  muted: '#8A839E',
  faint: '#ABA4BF',
  card: 'rgba(255,255,255,0.94)',
  cardBorder: '#FFFFFF',
  glass: 'rgba(255,255,255,0.58)',
  glassBorder: 'rgba(255,255,255,0.9)',
  tile: '#F2EFFA',
  toolActive: 'rgba(134,112,224,0.14)',
  accentDeep: '#6A56C8',
  primaryTop: '#B7A5F6',
  primaryBottom: '#8670E0',
  /** Words and glyphs on `accentDeep` and on the primary fill. */
  onAccent: '#FFFFFF',
  handle: 'rgba(59,46,82,0.18)',
  /** The rule between rows in the Messages list. */
  hairline: 'rgba(59,46,82,0.08)',
  up: '#17935C',
  down: '#D23E4B',
};

export type ChatPalette = { [K in keyof typeof light]: string };

/**
 * The app's ground (2026-11-18, the founder's purple theme from the "Phantom Redesign" reference): one flat near-black,
 * the lavender accent with deep ink on it, no card outlines, and the reference's grey and dividers.
 */
const black: ChatPalette = {
  groundTop: '#0E0E10',
  groundMid: '#0E0E10',
  groundBottom: '#0E0E10',
  heading: '#FFFFFF',
  onHeading: '#17132B',
  ink: '#FFFFFF',
  inkSoft: '#C9C9CF',
  muted: '#8E8E96',
  faint: '#5C5C63',
  card: '#18171D',
  cardBorder: 'transparent',
  glass: 'rgba(255,255,255,0.07)',
  /** Filled glass, no outline (2026-11-18). */
  glassBorder: 'transparent',
  tile: '#201E2B',
  toolActive: 'rgba(167,156,238,0.20)',
  accentDeep: '#A79CEE',
  primaryTop: '#A79CEE',
  primaryBottom: '#A79CEE',
  onAccent: '#17132B',
  handle: 'rgba(255,255,255,0.22)',
  hairline: '#1E1E20',
  up: '#2FD08A',
  down: '#FF5A67',
};

const SHADOWS: Record<ChatThemeName, readonly [string, string]> = {
  /** A lavender shadow, never a grey one: on the light ground a black shadow reads as dirt. */
  light: ['0 6px 18px rgba(92, 72, 160, 0.09)', '0 14px 34px rgba(92, 72, 160, 0.14)'],
  /** On black a shadow is depth, not colour. */
  black: ['0 6px 18px rgba(0, 0, 0, 0.45)', '0 14px 34px rgba(0, 0, 0, 0.6)'],
};

const ROOMS: Readonly<Record<ChatThemeName, ChatPalette>> = { light, black };

/**
 * A room's ground, by name, without putting that room in place.
 *
 * The cross-fade needs the palette it is LEAVING while the one it has arrived at is already in `chat`, and `chat` holds
 * exactly one at a time. This is the only way to read a room that is not the one being drawn.
 */
export function groundOf(theme: ChatThemeName): readonly [string, string, string] {
  const room = ROOMS[theme];
  return [room.groundTop, room.groundMid, room.groundBottom];
}

/** The palette in use. Read while drawing, never at import: it changes in place with the theme. */
export const chat: ChatPalette = { ...black };
export let chatShadow = SHADOWS.black[0];
export let chatShadowLg = SHADOWS.black[1];

/** Puts a room's palette in `chat`. The drawer calls it as it draws, before anything inside reads a colour. */
export function applyChatTheme(theme: ChatThemeName): void {
  Object.assign(chat, ROOMS[theme]);
  [chatShadow, chatShadowLg] = SHADOWS[theme];
}

export const chatType = Object.freeze({
  heading: { fontFamily: familyFor(600), fontSize: 29, lineHeight: 35, letterSpacing: -0.5 },
  subtitle: { fontFamily: familyFor(500), fontSize: 13, lineHeight: 19 },
  title: { fontFamily: familyFor(600), fontSize: 16, lineHeight: 21 },
  rowTitle: { fontFamily: familyFor(600), fontSize: 14.5, lineHeight: 19 },
  message: { fontFamily: familyFor(400), fontSize: 14, lineHeight: 20 },
  input: { fontFamily: familyFor(400), fontSize: 15, lineHeight: 21 },
  body: { fontFamily: familyFor(400), fontSize: 13.5, lineHeight: 19 },
  chip: { fontFamily: familyFor(500), fontSize: 13, lineHeight: 17 },
  small: { fontFamily: familyFor(500), fontSize: 11.5, lineHeight: 15 },
  label: { fontFamily: familyFor(700), fontSize: 11, lineHeight: 14, letterSpacing: 0.8 },
  button: { fontFamily: familyFor(600), fontSize: 14.5, lineHeight: 18 },
  value: { fontFamily: familyFor(700), fontSize: 14.5, lineHeight: 19 },
  action: { fontFamily: familyFor(700), fontSize: 22, lineHeight: 27, letterSpacing: -0.3 },
});
