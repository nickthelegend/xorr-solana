/**
 * Identity.tsx — the faces of things that have no logo: a wallet, a crew, and an empty screen (2026-11-18).
 *
 * They were letters on a flat gradient: a member was "5" in a purple square because their address began with a 5,
 * three members of one crew were three identical purple tiles, and an empty list was a grey circle with an outline in
 * it. All three read as placeholders. Each now draws from the same recipe the asset marks use (the agent gradients,
 * lit from 32% 26%), so a crew, a caller and a coin sit together as one family.
 *
 * - `WalletMark` — a wallet's own pattern: a mirrored 5×5 field derived from the address, on a gradient picked from
 *   it. Two wallets that share a first character no longer share a face, and the same wallet looks the same in a
 *   room, on the leaderboard and on its profile.
 * - `CrewCrest` — a crew's monogram, set in the heavy face on a lit gradient with the glass sheen and hairline rim of
 *   the asset marks.
 * - `Emblem` — the mark above an empty or waiting screen: the icon on a raised plate lit in the action blue, with the
 *   mint point of the XORR wordmark at its corner.
 *
 * Nothing here moves, so none of it joins the animated inventory.
 */
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { Icon, type IconName } from '@/design/Icon';
import { FONTS } from './fonts';
import { colors, type Gradient } from './tokens';

const PALETTE: readonly Gradient[] = Object.values(colors.agent);

/** FNV-1a over the string's code units: stable across platforms, and spreads addresses that share a prefix. */
export function identityHash(value: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** The gradient a name or address wears. The same input always gets the same pair. */
export function identityGradient(value: string): Gradient {
  return PALETTE[identityHash(value) % PALETTE.length]!;
}

/**
 * The 5×5 field for a wallet, mirrored left to right so it reads as a face rather than noise.
 *
 * Fifteen cells decide it (three columns × five rows); the other ten are their mirror. A field with fewer than five
 * cells lit is filled from a second hash, so no wallet draws as an almost empty tile.
 */
export function walletField(address: string): boolean[][] {
  const a = identityHash(address);
  const b = identityHash(`${address}:2`);
  const bit = (i: number) => (((i < 15 ? a : b) >>> (i % 15)) & 1) === 1;
  let cells = Array.from({ length: 15 }, (_, i) => bit(i));
  if (cells.filter(Boolean).length < 5) cells = cells.map((on, i) => on || ((b >>> i) & 1) === 1);
  return Array.from({ length: 5 }, (_, row) => {
    const left = [0, 1, 2].map((col) => cells[row * 3 + col]!);
    return [left[0]!, left[1]!, left[2]!, left[1]!, left[0]!];
  });
}

/** The squircle every identity tile shares: a third of its side, the asset squares' proportion. */
const CORNER = 0.3;
/** The glass sheen across the top of a crest, as on the brand coins. */
const SHEEN = 0.2;

function useGradientIds() {
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  return { fill: `id-g-${uid}`, sheen: `id-s-${uid}` };
}

/** A wallet's face. `address` is the full address; a shortened one still works, it just has fewer bits to draw from. */
export function WalletMark({
  address,
  size = 36,
  style,
}: {
  address: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const ids = useGradientIds();
  const g = identityGradient(address);
  const field = walletField(address);
  const inset = size * 0.2;
  const cell = (size - inset * 2) / 5;
  const dot = cell * 0.78;
  return (
    <View
      style={[{ width: size, height: size }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Defs>
          <RadialGradient id={ids.fill} cx="32%" cy="26%" r="100.5%">
            <Stop offset={0} stopColor={g.c1} />
            <Stop offset={0.74} stopColor={g.c2} />
          </RadialGradient>
        </Defs>
        <Rect width={size} height={size} rx={size * CORNER} fill={`url(#${ids.fill})`} />
        {field.flatMap((row, r) =>
          row.map((on, c) =>
            on ? (
              <Rect
                key={`${r}-${c}`}
                x={inset + c * cell + (cell - dot) / 2}
                y={inset + r * cell + (cell - dot) / 2}
                width={dot}
                height={dot}
                rx={dot * 0.32}
                fill={colors.ink}
                fillOpacity={0.88}
              />
            ) : null,
          ),
        )}
        <Rect
          x={StyleSheet.hairlineWidth / 2}
          y={StyleSheet.hairlineWidth / 2}
          width={size - StyleSheet.hairlineWidth}
          height={size - StyleSheet.hairlineWidth}
          rx={size * CORNER}
          fill="none"
          stroke={colors.ink28}
          strokeWidth={StyleSheet.hairlineWidth}
        />
      </Svg>
    </View>
  );
}

/** The letters a crew's crest carries: the first letter of its first two words, or of its one word. */
export function crestLetters(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  return words
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}

/** A crew's face: its monogram on a lit gradient with a glass sheen and a hairline rim. */
export function CrewCrest({
  name,
  size = 44,
  ring = false,
  style,
}: {
  name: string;
  size?: number;
  /** A black ring, for crests overlapped in a stack. */
  ring?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const ids = useGradientIds();
  const g = identityGradient(name);
  const letters = crestLetters(name);
  const fontSize = size * (letters.length > 1 ? 0.36 : 0.44);
  const rim = ring ? 2 : 0;
  return (
    <View
      style={[{ width: size, height: size }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Defs>
          <RadialGradient id={ids.fill} cx="32%" cy="26%" r="100.5%">
            <Stop offset={0} stopColor={g.c1} />
            <Stop offset={0.74} stopColor={g.c2} />
          </RadialGradient>
          <LinearGradient id={ids.sheen} x1="0" y1="0" x2="0" y2="1">
            <Stop offset={0} stopColor={colors.ink} stopOpacity={SHEEN} />
            <Stop offset={0.55} stopColor={colors.ink} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        {ring ? <Rect width={size} height={size} rx={size * CORNER} fill={colors.bg} /> : null}
        <Rect
          x={rim}
          y={rim}
          width={size - rim * 2}
          height={size - rim * 2}
          rx={(size - rim * 2) * CORNER}
          fill={`url(#${ids.fill})`}
        />
        <Rect
          x={rim}
          y={rim}
          width={size - rim * 2}
          height={(size - rim * 2) / 2}
          rx={(size - rim * 2) * CORNER}
          fill={`url(#${ids.sheen})`}
        />
        <Rect
          x={rim + StyleSheet.hairlineWidth / 2}
          y={rim + StyleSheet.hairlineWidth / 2}
          width={size - rim * 2 - StyleSheet.hairlineWidth}
          height={size - rim * 2 - StyleSheet.hairlineWidth}
          rx={(size - rim * 2) * CORNER}
          fill="none"
          stroke={colors.ink28}
          strokeWidth={StyleSheet.hairlineWidth}
        />
        {letters ? (
          <SvgText
            x={size / 2}
            y={size / 2 + (fontSize * 0.727) / 2}
            textAnchor="middle"
            fontFamily={FONTS['800']}
            fontSize={fontSize}
            letterSpacing={-fontSize * 0.02}
            fill={colors.ink}
          >
            {letters}
          </SvgText>
        ) : (
          <Circle cx={size / 2} cy={size / 2} r={size * 0.09} fill={colors.ink} fillOpacity={0.88} />
        )}
      </Svg>
    </View>
  );
}

/**
 * The mark above an empty or waiting screen.
 *
 * A raised plate one step above the card it sits on, lit from its top-left corner in the action blue, with the icon in
 * full ink and the mint point of the wordmark at its corner: the one place in an empty state that says XORR.
 */
export function Emblem({
  icon,
  size = 56,
  tone = 'accent',
  style,
}: {
  icon: IconName;
  size?: number;
  /** `accent` for a place to start; `quiet` for a list that is waiting on something else. */
  tone?: 'accent' | 'quiet';
  style?: StyleProp<ViewStyle>;
}) {
  const ids = useGradientIds();
  const r = size * 0.32;
  const glow = tone === 'accent' ? colors.accent : colors.brandLavender;
  return (
    <View
      style={[{ width: size, height: size }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id={ids.fill} cx="22%" cy="14%" r="95%">
            <Stop offset={0} stopColor={glow} stopOpacity={0.42} />
            <Stop offset={0.7} stopColor={glow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={size} height={size} rx={r} fill={colors.control} />
        <Rect width={size} height={size} rx={r} fill={`url(#${ids.fill})`} />
        <Rect
          x={0.5}
          y={0.5}
          width={size - 1}
          height={size - 1}
          rx={r}
          fill="none"
          stroke={colors.ghostBorder}
          strokeWidth={1}
        />
        <Circle cx={size - r * 0.62} cy={r * 0.62} r={size * 0.05} fill={colors.brandMint} />
      </Svg>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={Math.round(size * 0.43)} color={colors.ink} />
      </View>
    </View>
  );
}
