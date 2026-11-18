/**
 * The real logos of the venues, chains and data sources XORR trades on and reads from (2026-11-19, Nick: "add the real
 * logos of Solana and the other stuff"). Each is the project's own mark: DefiLlama's protocol and chain icons
 * (icons.llamao.fi) and Triad's own touch icon (triadmarkets.app), saved at 128px in assets/logos.
 *
 * A venue XORR knows no logo for draws its initials on the control grey, never someone else's mark.
 */
import React from 'react';
import { Image, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from './Text';
import { colors, space } from './tokens';

const LOGOS = {
  solana: require('../../assets/logos/solana.png'),
  jupiter: require('../../assets/logos/jupiter.png'),
  jupperps: require('../../assets/logos/jupperps.png'),
  phoenix: require('../../assets/logos/phoenix.png'),
  pacifica: require('../../assets/logos/pacifica.png'),
  adrena: require('../../assets/logos/adrena.png'),
  velocity: require('../../assets/logos/velocity.png'),
  bullet: require('../../assets/logos/bullet.png'),
  bulk: require('../../assets/logos/bulk.png'),
  gmtrade: require('../../assets/logos/gmtrade.png'),
  triad: require('../../assets/logos/triad.png'),
  world: require('../../assets/logos/world.png'),
  pumpfun: require('../../assets/logos/pumpfun.png'),
  pumpswap: require('../../assets/logos/pumpswap.png'),
  raydium: require('../../assets/logos/raydium.png'),
  meteora: require('../../assets/logos/meteora.png'),
  orca: require('../../assets/logos/orca.png'),
  geckoterminal: require('../../assets/logos/geckoterminal.png'),
  pyth: require('../../assets/logos/pyth.png'),
  hyperliquid: require('../../assets/logos/hyperliquid.png'),
  xstocks: require('../../assets/logos/xstocks.png'),
  backed: require('../../assets/logos/backed.png'),
  jito: require('../../assets/logos/jito.png'),
  circle: require('../../assets/logos/circle.png'),
} as const satisfies Record<string, ImageSourcePropType>;
export type VenueKey = keyof typeof LOGOS;

/** The names the app and server use for venues, onto a logo key. */
const ALIASES: Readonly<Record<string, VenueKey>> = {
  'jupiter-perps': 'jupperps',
  jupiterperps: 'jupperps',
  jup: 'jupiter',
  pump: 'pumpfun',
  'pump.fun': 'pumpfun',
  gecko: 'geckoterminal',
  'pyth-network': 'pyth',
  usdc: 'circle',
  sol: 'solana',
  'solana-localnet': 'solana',
  'solana-devnet': 'solana',
  'solana-fork': 'solana',
};

export function venueLogo(venue: string | null | undefined): ImageSourcePropType | null {
  if (!venue) return null;
  const k = venue.trim().toLowerCase();
  if (k in LOGOS) return LOGOS[k as VenueKey];
  const a = ALIASES[k];
  return a ? LOGOS[a] : null;
}

export function VenueLogo({
  venue,
  size = 20,
  round = false,
  style,
}: {
  venue: string;
  size?: number;
  /** A circle; otherwise a rounded square, as app icons are drawn. */
  round?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const src = venueLogo(venue);
  const r = round ? size / 2 : Math.round(size * 0.28);
  if (src) {
    return <Image source={src} style={[{ width: size, height: size, borderRadius: r }, style as object]} accessibilityLabel={`${venue} logo`} />;
  }
  return (
    <View style={[{ width: size, height: size, borderRadius: r, backgroundColor: colors.control, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Text variant="label" color={colors.ink55} style={{ fontSize: Math.max(8, Math.round(size * 0.42)), lineHeight: Math.round(size * 0.5) }}>
        {venue.slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}

/** Several venues as overlapping logos (Hyperliquid-style "listed on"), with the count beyond `max`. */
export function VenueStack({ venues, size = 18, max = 4 }: { venues: readonly string[]; size?: number; max?: number }) {
  const shown = venues.slice(0, max);
  const more = venues.length - shown.length;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }} accessibilityLabel={`${venues.length} venues`}>
      {shown.map((v, i) => (
        <View key={v} style={{ marginLeft: i === 0 ? 0 : -Math.round(size * 0.3), borderRadius: size / 2 + 2, borderWidth: 1.5, borderColor: colors.bg }}>
          <VenueLogo venue={v} size={size} round />
        </View>
      ))}
      {more > 0 ? (
        <Text variant="meta" style={{ marginLeft: space.s4 }}>
          {`+${more}`}
        </Text>
      ) : null}
    </View>
  );
}

/** A venue as its logo and its name, for a "Venue" row's value. */
export function VenueName({ venue, name, size = 18 }: { venue: string; name: string; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6, flexShrink: 1 }}>
      <VenueLogo venue={venue} size={size} />
      <Text variant="rowValue" numberOfLines={1} style={{ flexShrink: 1 }}>
        {name}
      </Text>
    </View>
  );
}
