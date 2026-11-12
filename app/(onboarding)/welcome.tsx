/**
 * Screen 1 — Splash. screens.md Group B.
 *
 * Lives at /welcome, NOT at the group index: both (onboarding) and (tabs) previously
 * declared an index route, so expo-router resolved "/" to whichever it found first and the
 * Home tab rendered the splash. The tabs group owns "/" now.
 *
 * Since 2026-09-16 it opens on xorr.finance's coin art (`CoinHero`: the film on the web, its still on a phone) under the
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
import { CoinHero } from '@/design/CoinHero';
import { Button, Fill, Press, Screen, signIn, Text, colors, size, space } from '@/ui';
import { Rise } from '@/ui/Rise';
import { devAuthAvailable, useDevSession } from '@/auth/devSession';

const WORDMARK = require('../../assets/brand/xorr-wordmark.png');
/** The wordmark art is 833×166; drawn at the landing header's height. */
const WORDMARK_H = 18;
const WORDMARK_W = Math.round((WORDMARK_H * 833) / 166);

export default function Splash() {
  const router = useRouter();
  return (
    <Screen gutter="none">
      <Fill>
        <Rise index={0} style={{ flex: 1 }}>
          <CoinHero style={{ flex: 1 }} />
          <View style={{ position: 'absolute', top: space.s8, left: 0, right: 0, alignItems: 'center' }}>
            <Image
              source={WORDMARK}
              accessibilityLabel={brand.WORDMARK}
              style={{ width: WORDMARK_W, height: WORDMARK_H }}
              contentFit="contain"
            />
          </View>
        </Rise>
      </Fill>

      <View style={{ paddingHorizontal: space.gutter }}>
        <Rise index={1}>
          <Text variant="onboardingTitle" align="center">
            Stocks, perps, predictions and memes
          </Text>
          <Text variant="body" color={colors.ink55} align="center" style={{ marginTop: space.s8 }}>
            One Solana app. You sign every trade.
          </Text>
        </Rise>

        <Rise index={2} style={{ marginTop: space.s26 }}>
          <Button label="Get started" variant="accent" onPress={() => router.push('/goals')} />
          {/* A wallet that already exists goes straight to the email step, not through the questions a new one answers. */}
          <Button label="Sign in" variant="ghost" onPress={signIn} style={{ marginTop: space.s10 }} />
          {devAuthAvailable ? (
            <Button
              label="Developer sign-in"
              variant="secondary"
              testID="welcome-dev-signin"
              style={{ marginTop: space.s10 }}
              onPress={() => {
                // Dev builds on a test chain only: a fresh local keypair stands in for an account (devSession.ts).
                useDevSession.getState().start();
                router.replace('/');
              }}
            />
          ) : null}
          {/*
            A way in that costs nothing (2026-09-21).
            
            Everything this app can show — the market, what backs each token, the issuer's own controls over it — sat
            behind an email code, so anyone weighing up whether to open an account had to open one first. The xStocks
            market reads live without a session and is the most convincing thing here, so it is offered before the ask.
          */}
          <Press
            onPress={() => router.push('/trade')}
            accessibilityRole="link"
            accessibilityLabel="Browse markets without an account"
            hitHeight={size.hit}
            testID="welcome-see-market"
            style={{ alignSelf: 'center', marginTop: space.s6 }}
          >
            <Text variant="control" color={colors.ink70}>
              Browse markets first
            </Text>
          </Press>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: space.s10 }}>
            <Text variant="footnote" color={colors.ink38}>
              {'By continuing you agree to the '}
            </Text>
            <Press
              onPress={() => router.push('/legal/terms')}
              accessibilityRole="link"
              accessibilityLabel="Read the Terms"
              hitHeight={size.hit}
            >
              <Text variant="footnote" color={colors.ink65}>
                Terms
              </Text>
            </Press>
            <Text variant="footnote" color={colors.ink38}>
              {' and '}
            </Text>
            <Press
              onPress={() => router.push('/legal/privacy')}
              accessibilityRole="link"
              accessibilityLabel="Read the Privacy Policy"
              hitHeight={size.hit}
            >
              <Text variant="footnote" color={colors.ink65}>
                Privacy Policy
              </Text>
            </Press>
          </View>
        </Rise>
      </View>
    </Screen>
  );
}
