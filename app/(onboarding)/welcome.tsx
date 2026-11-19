/**
 * Welcome (2026-11-19, rebuilt on Clashy v2's onboarding at Nick's ask): the wordmark and Skip across the top, four
 * slides of what XORR is for, each a tall art card over a big line and one short sentence, dots, and one white pill.
 *
 * The art is XORR's own: ChatGPT scenes of the agent in the app's glass-and-lavender style (assets/art/scenes), played as
 * Lottie loops (src/ui/Lottie.tsx, made by scripts/make-lottie.py); a build without the native player, the web and
 * reduced motion show the still scene. "Get started" goes on to the goals, sign-in, name and funding steps; the last
 * slide also offers signing in to an account that exists, browsing without one, and the terms.
 *
 * Lives at /welcome, not at the group index: both (onboarding) and (tabs) once declared an index route, and the Home tab
 * rendered the splash. No balance appears here: there is no account yet to have one.
 */
import React, { useRef, useState } from 'react';
import { FlatList, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Press, Screen, signIn, Text, XorrWordmark, colors, radius, size, space } from '@/ui';
import { Lottie, type LottieName } from '@/ui/Lottie';
import { selectionTick } from '@/ui/haptics';
import { devAuthAvailable, useDevSession } from '@/auth/devSession';
import { Float } from '@/ui/Float';


type Slide = { art: LottieName; title: string; body: string };
/** What XORR does first: an agent trading for you, inside limits you sign; then copying with proof; the markets last. */
const SLIDES: readonly Slide[] = [
  {
    art: 'onb-agent',
    title: 'Your agent trades for you.',
    body: 'It trades on Solana around the clock while you get on with your day.',
  },
  {
    art: 'onb-keys',
    title: 'Inside limits you sign.',
    body: 'You pick what it may spend and for how long. One tap stops it.',
  },
  {
    art: 'onb-copy',
    title: 'Copy strategies with receipts.',
    body: 'Every strategy shows its live record on chain and a luck check before you copy it.',
  },
  {
    art: 'onb-markets',
    title: 'Every market in one app.',
    body: 'Tokenized stocks, perps, prediction markets and memecoins, from one wallet.',
  },
];

export default function Welcome() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const w = Math.min(width, 520);
  const [i, setI] = useState(0);
  // The card fits the slide's measured height too: the title, up to three lines of body and the gaps take about 190pt,
  // and the card keeps 9:16 in what is left, so a short phone never pushes the words under the dots.
  const [slideH, setSlideH] = useState(0);
  const fit = slideH > 0 ? Math.floor(((slideH - 190) * 9) / 16) : 236;
  const card = Math.max(120, Math.min(w - 120, 236, fit));
  const list = useRef<FlatList<Slide>>(null);
  const last = i >= SLIDES.length - 1;
  const start = () => router.push('/goals');
  const next = () => {
    selectionTick();
    if (last) return start();
    list.current?.scrollToIndex({ index: i + 1 });
    setI(i + 1);
  };

  return (
    <Screen gutter="none">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.gutter, height: size.hit }}>
        <XorrWordmark height={18} />
        {last ? null : (
          <Press accessibilityRole="button" accessibilityLabel="Skip the introduction" hitHeight={size.hit} onPress={start}>
            <Text variant="control" color={colors.ink}>
              Skip
            </Text>
          </Press>
        )}
      </View>

      <FlatList
        ref={list}
        data={SLIDES}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(s) => s.art}
        getItemLayout={(_, k) => ({ length: w, offset: w * k, index: k })}
        onMomentumScrollEnd={(e) => {
          const k = Math.round(e.nativeEvent.contentOffset.x / w);
          if (k !== i) {
            selectionTick();
            setI(k);
          }
        }}
        style={{ flex: 1 }}
        onLayout={(e) => setSlideH(e.nativeEvent.layout.height)}
        renderItem={({ item, index }) => (
          <View style={{ width: w, paddingHorizontal: space.gutter, paddingBottom: space.s16, alignItems: 'center', justifyContent: 'center' }}>
            {/* The card drifts gently (`<Float>`), so the art reads as alive while you read. */}
            <Float>
              <ArtCard art={item.art} width={card} live={index === i} />
            </Float>
            <Text variant="title" align="center" style={{ marginTop: space.s20, fontSize: 30, lineHeight: 36, letterSpacing: -0.6 }}>
              {item.title}
            </Text>
            <Text variant="body" color={colors.ink55} align="center" style={{ marginTop: space.s10, maxWidth: 330 }}>
              {item.body}
            </Text>
          </View>
        )}
      />

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.s6, marginBottom: space.s18 }}>
        {SLIDES.map((s, k) => (
          <View
            key={s.art}
            style={{ width: k === i ? 22 : 6, height: 6, borderRadius: 3, backgroundColor: k === i ? colors.ink : colors.control }}
          />
        ))}
      </View>

      <View style={{ paddingHorizontal: space.gutter, gap: space.s4 }}>
        <Press
          testID="welcome-next"
          accessibilityRole="button"
          accessibilityLabel={last ? 'Get started' : 'Next'}
          onPress={next}
          style={{ height: 54, borderRadius: radius.full, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text variant="button" color={colors.bg}>
            {last ? 'Get started' : 'Next'}
          </Text>
        </Press>
        {/*
          The last slide's other ways in keep their room on every slide, hidden until it, so the slides above never
          change height and the words never slide under the dots (2026-11-19).
        */}
        <View
          pointerEvents={last ? 'auto' : 'none'}
          accessibilityElementsHidden={!last}
          importantForAccessibility={last ? 'auto' : 'no-hide-descendants'}
          style={{ opacity: last ? 1 : 0, gap: space.s4 }}
        >
          <>
            {/* A wallet that already exists goes straight to the email step, not through the questions a new one answers. */}
            <Press accessibilityRole="button" accessibilityLabel="I have an account" hitHeight={size.hit} onPress={signIn} style={{ alignItems: 'center', justifyContent: 'center', height: size.hit }}>
              <Text variant="control" color={colors.ink}>
                I have an account
              </Text>
            </Press>
            {devAuthAvailable ? (
              <Press
                accessibilityRole="button"
                accessibilityLabel="Developer sign-in"
                testID="welcome-dev-signin"
                hitHeight={size.hit}
                onPress={() => {
                  // Dev builds on a test chain only: a fresh local keypair stands in for an account (devSession.ts).
                  useDevSession.getState().start();
                  router.replace('/');
                }}
                style={{ alignItems: 'center', justifyContent: 'center', height: size.hit }}
              >
                <Text variant="control" color={colors.accent}>
                  Developer sign-in
                </Text>
              </Press>
            ) : null}
            {/*
              A way in that costs nothing (2026-09-21): the xStocks market reads live without a session and is the most
              convincing thing here, so it is offered before the ask.
            */}
            <Press
              onPress={() => router.push('/trade')}
              accessibilityRole="link"
              accessibilityLabel="Browse markets without an account"
              hitHeight={size.hit}
              testID="welcome-see-market"
              style={{ alignSelf: 'center' }}
            >
              <Text variant="meta" color={colors.ink55}>
                Browse markets first
              </Text>
            </Press>
          </>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: space.s6 }}>
          <Text variant="footnote" color={colors.ink38}>
            {'By continuing you agree to the '}
          </Text>
          <Press onPress={() => router.push('/legal/terms')} accessibilityRole="link" accessibilityLabel="Read the Terms" hitHeight={size.hit}>
            <Text variant="footnote" color={colors.ink65}>
              Terms
            </Text>
          </Press>
          <Text variant="footnote" color={colors.ink38}>
            {' and '}
          </Text>
          <Press onPress={() => router.push('/legal/privacy')} accessibilityRole="link" accessibilityLabel="Read the Privacy Policy" hitHeight={size.hit}>
            <Text variant="footnote" color={colors.ink65}>
              Privacy Policy
            </Text>
          </Press>
        </View>
      </View>
    </Screen>
  );
}

/**
 * A slide's art as Clashy's tall card: 9:16, rounded 32, a lavender glow rising from the bottom, and the scene in it.
 * Only the slide on screen plays its animation, so four loops never run at once.
 */
function ArtCard({ art, width, live }: { art: LottieName; width: number; live: boolean }) {
  const height = Math.round((width * 16) / 9);
  const id = `glow-${art}`;
  return (
    <View style={{ width, height, borderRadius: 32, overflow: 'hidden', backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={width} height={height} style={{ position: 'absolute' }}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="78%" r="70%">
            <Stop offset="0" stopColor={colors.brandCard} stopOpacity={0.42} />
            <Stop offset="0.6" stopColor={colors.brandCard} stopOpacity={0.08} />
            <Stop offset="1" stopColor={colors.brandCard} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width={width} height={height} fill={`url(#${id})`} />
      </Svg>
      {live ? <Lottie name={art} size={width + 24} /> : <Lottie name={art} size={width + 24} still />}
    </View>
  );
}
