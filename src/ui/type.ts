/**
 * type.ts — the type scale.
 *
 * Fourteen roles on whole sizes (2026-11-18, `docs/v2/LAYOUT-STUDY.md`, "Recommended type scale"). It replaced 38
 * roles across 24 sizes, seven of them half-points, with a floor of 9.5: the leaders (OKX, Jupiter, Hyperliquid)
 * get by with five or six sizes, draw hero figures at 600 rather than 700, set rows at 16 and secondary text at 12–13.
 *
 *   displayL 40   displayM 34   amount 48   title 22   tab 18   section 18   rowTitle 16
 *   rowValue 16   body 15       meta 13     pill 13    button 16   label 12   micro 11
 *
 * The old names stay, each as an ALIAS of one role (`LEGACY` below), so the 324 screens that say `secondary` or
 * `rowPrimary` take the new scale without being rewritten, and a rebuilt screen says `meta` or `rowTitle`. An alias
 * is the same object as its role: there are 14 sets of metrics in this file and no more, which the design-system
 * test counts.
 *
 * Every role carries `fontFamily`, `fontSize`, `lineHeight` and `letterSpacing` in **absolute points**. React Native
 * has no `em` and no unitless `line-height`, and a missing `lineHeight` leaves the box to each platform's metrics.
 *
 * ## Weight is named twice, on purpose
 *
 * Each role sets BOTH a registered family (`Inter-SemiBold`) and the matching `fontWeight`. Android does not
 * synthesise weights for a custom family, so the family must name the weight; the web matches on family *and* weight
 * through `react-native-web`'s CSS, so dropping the weight leaves the browser to pick one. `fonts.ts` owns the map.
 *
 * ## Tabular figures on numbers only
 *
 * The figure roles (`displayL`, `displayM`, `amount`, `rowValue`, `pill`) set `tabular-nums` so a price column does not
 * re-flow as digits change. Words do not: Inter's tabular "1" is wide and loosens "1 call". `<Value>` and `<Price>`
 * force tabular figures on whatever role they are given.
 */
import type { TextStyle } from 'react-native';
import { familyFor } from './fonts';
import { colors } from './tokens';

/** Shared by every role. `includeFontPadding: false` removes Android's extra ascent/descent padding. */
const base = { includeFontPadding: false } satisfies TextStyle;

const tabular = { fontVariant: ['tabular-nums'] } satisfies TextStyle;

type Variant = TextStyle & {
  fontFamily: string;
  fontWeight: TextStyle['fontWeight'];
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
};

/** The weights the scale uses. */
type Weight = '400' | '500' | '600' | '700';

const v = (weight: Weight, fontSize: number, lineHeight: number, letterSpacing: number, extra?: TextStyle): Variant =>
  Object.freeze({
    ...base,
    fontFamily: familyFor(weight),
    fontWeight: weight,
    fontSize,
    lineHeight,
    letterSpacing,
    ...extra,
  });

/** The fourteen roles. Size / line · weight · tracking, from the study's table. */
export const roles = Object.freeze({
  /** Home balance, Portfolio, a strategy's forward return. 40/48 · 600 · −0.8 (−2%). Decimals go in `ink55`. */
  displayL: v('600', 40, 48, -0.8, tabular),
  /** An asset's price, a meme's market cap, a prediction's chance. 34/40 · 600 · −0.7 */
  displayM: v('600', 34, 40, -0.7, tabular),
  /** The ticket's keypad entry, and only that. 48/56 · 600 · −1.0 */
  amount: v('600', 48, 56, -1, tabular),
  /** Screen titles. 22/28 · 700 · −0.3 */
  title: v('700', 24, 30, -0.4),
  /** Level-1 text tabs. 18/24 · 700 active (600 idle, set by the tab) · −0.2 */
  tab: v('700', 18, 24, -0.2),
  /** Section and sheet titles, sentence case. 18/24 · 600 · −0.2 */
  section: v('600', 17, 22, -0.2),
  /** A list row's name. 16/20 · 600 */
  rowTitle: v('600', 15, 20, 0),
  /** A list row's figure. 16/20 · 600 · tabular */
  rowValue: v('600', 15, 20, 0, tabular),
  /** Reading text. 15/22 · 400 · proportional */
  body: v('400', 15, 22, 0),
  /** Row line 2 and captions. 13/18 · 400 · `ink55` */
  meta: v('400', 13, 18, 0),
  /** Change pills, chips, time chips. 13/16 · 600 · tabular */
  pill: v('600', 13, 16, 0, tabular),
  /** Button labels. 16/20 · 600 */
  button: v('600', 16, 20, 0),
  /** Column headers, stat labels. 12/16 · 500 · `ink55` */
  label: v('500', 12, 16, 0),
  /** Badges: CALLER, LIKELY LUCK, HOT. 11/14 · 600 · +0.4 · caps. The floor of the scale. */
  micro: v('600', 11, 14, 0.4, { textTransform: 'uppercase' }),
});

export type Role = keyof typeof roles;

/**
 * The old role names, each pointing at the role that replaced it (the study's "Replaces" column). Kept so nothing
 * breaks; new code names a role.
 *
 * Two calls the table leaves open, made here: the swap amount (`amountLg`) and a backtest's end value (`amountMd`) are
 * hero figures, not keypad entries, so they take `displayM` rather than the 48pt `amount`; and the numeric chart
 * markers (`chip*`) take `micro`, the one role small enough to sit on a price axis.
 */
export const LEGACY = Object.freeze({
  heroAmount: 'amount',
  heroBalance: 'displayL',
  pnlHero: 'displayL',
  priceLg: 'displayM',
  priceMd: 'displayM',
  priceSm: 'displayM',
  amountLg: 'displayM',
  amountMd: 'displayM',
  onboardingTitle: 'title',
  titleLg: 'title',
  screenTitle: 'title',
  sheetTitle: 'section',
  cardTitleLg: 'section',
  cardTitle: 'rowTitle',
  rowPrimaryLg: 'rowTitle',
  rowPrimary: 'rowTitle',
  value: 'rowValue',
  bodyLg: 'body',
  bodySm: 'meta',
  secondary: 'meta',
  secondarySm: 'meta',
  delta: 'pill',
  control: 'pill',
  orbName: 'label',
  orbStatus: 'label',
  chipSm: 'micro',
  chip: 'micro',
  chipLg: 'micro',
  chipDelta: 'pill',
  /** A caps eyebrow is now a sentence-case section title. */
  eyebrow: 'section',
  /** The small eyebrow labelled a field or a tile: a `label` now, sentence case. */
  eyebrowSm: 'label',
  tag: 'micro',
  tagSm: 'micro',
  tabLabel: 'label',
  footnote: 'meta',
  footnoteSm: 'label',
} as const satisfies Record<string, Role>);

type LegacyName = keyof typeof LEGACY;

const legacy = Object.fromEntries(
  Object.entries(LEGACY).map(([name, role]) => [name, roles[role as Role]]),
) as { readonly [K in LegacyName]: (typeof roles)[(typeof LEGACY)[K]] };

/** Every name a `<Text variant>` accepts: the 14 roles, then their aliases. */
export const type = Object.freeze({ ...roles, ...legacy });

export type TypeVariant = keyof typeof type;

/** The role a variant draws as. */
export function roleOf(variant: TypeVariant): Role {
  return (variant in roles ? variant : LEGACY[variant as LegacyName]) as Role;
}

/** The floor: nothing in the scale, and no font scaled down for a narrow device, goes under 11. */
export const MIN_FONT_SIZE = 11;

/** The floor for grey text. A grey under 12 is the contrast failure the study measured (`ink40` at 9.5–11.5). */
export const MIN_GREY_FONT_SIZE = 12;

/** Default ink per role. Two text inks: white, and `ink55` for everything secondary. */
const roleColor: Readonly<Record<Role, string>> = {
  displayL: colors.ink,
  displayM: colors.ink,
  amount: colors.ink,
  title: colors.ink,
  tab: colors.ink,
  section: colors.ink,
  rowTitle: colors.ink,
  rowValue: colors.ink,
  body: colors.ink,
  meta: colors.ink55,
  pill: colors.ink,
  button: colors.ink,
  label: colors.ink55,
  micro: colors.ink,
};

/** An alias keeps its old default ink only where that ink meant something other than "secondary". */
const aliasColor: Partial<Record<LegacyName, string>> = {
  bodySm: colors.ink55,
  delta: colors.ink55,
  orbName: colors.ink,
  orbStatus: colors.accent,
};

export const variantColor: Readonly<Record<TypeVariant, string>> = Object.freeze(
  Object.fromEntries(
    (Object.keys(type) as TypeVariant[]).map((name) => [
      name,
      aliasColor[name as LegacyName] ?? roleColor[roleOf(name)],
    ]),
  ) as Record<TypeVariant, string>,
);

/** The figure roles. `<Value>` and `<Price>` refuse to leave these without tabular figures. */
export const numericRoles = Object.freeze(['displayL', 'displayM', 'amount', 'rowValue', 'pill'] as const satisfies readonly Role[]);

/** Every variant that draws as a figure role, aliases included. */
export const numericVariants = Object.freeze(
  (Object.keys(type) as TypeVariant[]).filter((name) => (numericRoles as readonly Role[]).includes(roleOf(name))),
);

/**
 * The greys a screen may still pass as a text colour, folded onto the one secondary ink.
 *
 * The app had eleven greys for text, eight of them under 4.5:1 on the ground. The study's fix is two inks: white, and
 * `ink55`. Screens pass `colors.ink45` or `colors.ink70` in hundreds of places, so the fold happens once, here, where
 * every string is drawn. `ink35` is left alone: it is the disabled control's ink, and the one grey allowed under 4.5:1.
 */
const FOLDED_GREYS: ReadonlySet<string> = new Set<string>([
  colors.ink70,
  colors.ink65,
  colors.ink50,
  colors.ink45,
  colors.ink40,
  colors.ink38,
  colors.ink32,
  colors.ink30,
  colors.ink28,
]);

/**
 * The ink a text is drawn in. A folded grey becomes `ink55`; and grey is never drawn under 12pt, so a grey badge at the
 * 11pt `micro` role is drawn white instead (its fill already says it is quiet).
 */
export function textInk(variant: TypeVariant, ink: string): string {
  const folded = FOLDED_GREYS.has(ink) ? colors.ink55 : ink;
  if (folded === colors.ink55 && type[variant].fontSize < MIN_GREY_FONT_SIZE) return colors.ink;
  return folded;
}
