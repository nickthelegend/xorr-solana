/**
 * Screen 1 — Splash. screens.md Group B.
 *
 * Lives at /welcome, NOT at the group index: both (onboarding) and (tabs) previously
 * declared an index route, so expo-router resolved "/" to whichever it found first and the
 * Home tab rendered the splash. The tabs group owns "/" now.
 *
 * 2026-11-19: three slides (TourPager) on what XORR is for, after Clashy v2's welcome; the coin art below is history.
 *
 * Since 2026-09-16 it opened on xorr.finance's coin art (`CoinHero`: the film on the web, its still on a phone) under the
 * same XORR. wordmark, with the tagline as the one headline and the landing's white call to action, so the first
 * screen of the app and the first screen of the site read as one product. The card of pills and agent faces it
 * replaces said the same thing in smaller type.
 *
 * No balance appears here, invented or otherwise: there is no account yet to have one, and the app's own route sweep
 * asserts the prototype's figures are gone.
 */
import React from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { brand } from '@/design/brand';
import { Button, Fill, Press, Screen, signIn, Text, colors, size, space } from '@/ui';
import { TourPager, type TourPage } from '@/ui/TourPager';
import { devAuthAvailable, useDevSession } from '@/auth/devSession';

const WORDMARK = require('../../assets/brand/xorr-wordmark.png');
/** The wordmark art is 833×166; drawn at the landing header's height. */
const WORDMARK_H = 18;
const WORDMARK_W = Math.round((WORDMARK_H * 833) / 166);

/**
 * The three slides (2026-11-19, after Clashy v2's welcome, in XORR's own look): what XORR is for, in the order a trader
 * meets it. The art is the app's own 3D set; the slides are where the Lottie versions go once the dev client carries a
 * native Lottie player.
 */
const PAGES: readonly TourPage[] = [
  {
    key: 'agent',
    art: <Image source={require('../../assets/art/agent-avatar.png')} style={{ width: 220, height: 220 }} contentFit="contain" />,
    title: 'Your agent trades for you',
    body: 'Spin one up, set its limits, and it trades stocks, perps, predictions and memes on Solana.',
  },
  {
    key: 'copy',
    art: <Image source={require('../../assets/art/strategy-candles.png')} style={{ width: 230, height: 230 }} contentFit="contain" />,
    title: 'Copy strategies with receipts',
    body: 'Every strategy shows its record on chain and a luck score before you copy it.',
  },
  {
    key: 'keys',
    art: <Image source={require('../../assets/art/verified.png')} style={{ width: 210, height: 210 }} contentFit="contain" />,
    title: 'Your keys, your limits',
    body: 'You sign every limit the agent works inside. One tap stops everything.',
  },
];

export default function Splash() {
  const router = useRouter();
  return (
    <Screen gutter="none">
      <View style={{ alignItems: 'center', paddingTop: space.s8 }}>
        <Image source={WORDMARK} accessibilityLabel={brand.WORDMARK} style={{ width: WORDMARK_W, height: WORDMARK_H }} contentFit="contain" />
      </View>

      <Fill>
        <TourPager pages={PAGES} doneLabel="Get started" onDone={() => router.push('/goals')} />
      </Fill>

      <View style={{ paddingHorizontal: space.gutter, gap: space.s4 }}>
        {/* A wallet that already exists goes straight to the email step, not through the questions a new one answers. */}
        <Button label="I have an account" variant="ghost" onPress={signIn} />
        {devAuthAvailable ? (
          <Button
            label="Developer sign-in"
            variant="ghost"
            testID="welcome-dev-signin"
            onPress={() => {
              // Dev builds on a test chain only: a fresh local keypair stands in for an account (devSession.ts).
              useDevSession.getState().start();
              router.replace('/');
            }}
          />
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
          <Text variant="control" color={colors.ink70}>
            Browse markets first
          </Text>
        </Press>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: space.s4 }}>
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
