/**
 * The first-run tour (2026-11-13): three cards, once per phone, the first time Home opens signed in.
 *
 *   1. Every market in one app: stocks, perps, predictions and memes.
 *   2. Swipe to discover: the deck, right to buy, left to skip, up to watch.
 *   3. Nothing trades without you: every order is reviewed, then held to confirm, then signed by your wallet.
 *
 * The art is drawn from the app's own parts (asset marks with their real logos, the deck's cards, the hold's ring), and
 * shows no figures: there is nothing to price on a tour. Finishing or skipping it remembers that it was seen, then asks
 * about notifications if the phone never has.
 */
import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import Svg, { Circle } from 'react-native-svg';
import { logoProps, perpLogoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import { permissionUnasked } from '@/notifications';
import { markTourSeen } from '@/home/tour';
import { AssetMark, Emblem, Screen, Text, colors, radius, space } from '@/ui';
import { TourPager } from '@/ui/TourPager';

export default function Tour() {
  const router = useRouter();
  const done = async () => {
    await markTourSeen();
    router.replace((await permissionUnasked()) ? '/notify' : '/');
  };
  return (
    <Screen gutter="none">
      <TourPager
        doneLabel="Start trading"
        onDone={() => void done()}
        pages={[
          {
            key: 'markets',
            art: <MarketsArt />,
            title: 'Every market in one app',
            body: 'Tokenized stocks, perps on eight venues, prediction markets and memes, all on Solana.',
          },
          {
            key: 'deck',
            art: <DeckArt />,
            title: 'Swipe to discover',
            body: 'Right to buy, left to skip, up to watch. A right swipe opens the order; it never trades by itself.',
          },
          {
            key: 'hold',
            art: <HoldArt />,
            title: 'Nothing trades without you',
            body: 'You review every order, hold to confirm it, and your wallet signs it. XORR never holds your keys.',
          },
        ]}
      />
    </Screen>
  );
}

const MARKETS = [
  { symbol: 'NVDAx', label: 'Stocks', perp: false },
  { symbol: 'SOL', label: 'Perps', perp: true },
  { symbol: 'BTC', label: 'Predictions', perp: true },
  { symbol: 'BONK', label: 'Memes', perp: true },
];

function MarketsArt() {
  const logos = useLogos(MARKETS.map((m) => m.symbol));
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        width: 240,
        gap: space.s14,
        justifyContent: 'center',
      }}
    >
      {MARKETS.map((m, i) => (
        <View
          key={m.label}
          style={{
            width: 112,
            height: 112,
            borderRadius: radius.panel,
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.cardBorder,
            alignItems: 'center',
            justifyContent: 'center',
            gap: space.s10,
            transform: [{ rotate: `${i % 2 ? 4 : -4}deg` }],
          }}
        >
          {m.label === 'Predictions' ? (
            // An outcome, not a coin: the Bitcoin logo here read as a crypto market.
            <Emblem icon="target" size={44} />
          ) : (
            <AssetMark
              gradient={assetGradient(m.symbol)}
              {...(m.perp ? perpLogoProps(logos, m.symbol) : logoProps(logos, m.symbol))}
              size={44}
            />
          )}
          <Text variant="control" color={colors.ink70}>
            {m.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

function DeckArt() {
  // The middle card on top, the two beside it showing their stamps on their outer halves.
  // Each card carries a real market's mark and name, as the deck deals them; no figure, because none is live here.
  const stamps = [
    { text: 'SKIP', color: colors.ink70, deg: -14, x: -74, side: 'flex-start' as const, symbol: 'BONK', kind: 'Meme', perp: true },
    { text: 'BUY', color: colors.up, deg: 14, x: 74, side: 'flex-end' as const, symbol: 'SOL', kind: 'Perp', perp: true },
    { text: 'WATCH', color: colors.accent, deg: 0, x: 0, side: 'center' as const, symbol: 'NVDAx', kind: 'Stock', perp: false },
  ];
  const logos = useLogos(stamps.map((c) => c.symbol));
  return (
    <View style={{ width: 280, height: 240, alignItems: 'center', justifyContent: 'center' }}>
      {stamps.map((s, i) => (
        <View
          key={s.text}
          style={{
            position: 'absolute',
            width: 130,
            height: 180,
            borderRadius: radius.panelXl,
            backgroundColor: i === 2 ? colors.control : colors.surface,
            borderWidth: 1,
            borderColor: colors.ghostBorder,
            alignItems: s.side,
            justifyContent: 'flex-start',
            padding: space.s12,
            transform: [{ translateX: s.x }, { rotate: `${s.deg}deg` }],
          }}
        >
          <View
            style={{
              borderWidth: 2,
              borderColor: s.color,
              borderRadius: radius.tile,
              paddingHorizontal: space.s8,
            }}
          >
            <Text variant="control" color={s.color}>
              {s.text}
            </Text>
          </View>
          <View style={{ flex: 1, justifyContent: 'flex-end', alignSelf: 'stretch', gap: space.s6 }}>
            <AssetMark
              gradient={assetGradient(s.symbol)}
              {...(s.perp ? perpLogoProps(logos, s.symbol) : logoProps(logos, s.symbol))}
              size={34}
            />
            <Text variant="rowPrimary">{s.symbol}</Text>
            <Text variant="secondarySm" color={colors.ink45}>
              {s.kind}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function HoldArt() {
  const d = 150;
  const r = 66;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ alignItems: 'center', gap: space.s18 }}>
      <Svg width={d} height={d} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={d / 2} cy={d / 2} r={r} stroke={colors.control} strokeWidth={8} fill="none" />
        <Circle
          cx={d / 2}
          cy={d / 2}
          r={r}
          stroke={colors.up}
          strokeWidth={8}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={[c, c]}
          strokeDashoffset={c * 0.28}
        />
      </Svg>
      <View
        style={{
          paddingHorizontal: space.s22,
          height: 48,
          borderRadius: radius.full,
          backgroundColor: colors.up,
          justifyContent: 'center',
        }}
      >
        <Text variant="button" color={colors.bg}>
          Hold to confirm
        </Text>
      </View>
    </View>
  );
}
