/**
 * A screen this build does not have (2026-09-19).
 *
 * The Solana build hides the Base-only screens (`src/nav/solanaRoutes.ts`); a link or bookmark that still reaches one
 * lands here, and says what is true — this exists on the Base build and not on this network — rather than drawing a
 * screen that reads the wrong chain.
 */
import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { ArtHero, Button, Fill, HeaderBar, Screen, Text, space } from '@/ui';

const ART = require('../assets/art/verified.png');

export default function NotHere() {
  return (
    <Screen>
      <HeaderBar
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        title={<Text variant="screenTitle">Not on Solana</Text>}
      />
      <Fill style={{ justifyContent: 'center' }}>
        {/* Sanctum's sheet (2026-11-19): the art, one title, one line, then the ways on. */}
        <ArtHero
          art={ART}
          title="Not on this network"
          line="That screen is unavailable on Solana. Open Trade to browse the supported markets."
        />
        <View style={{ marginTop: space.s8, gap: space.s10 }}>
          <Button label="Trade xStocks" onPress={() => router.replace('/xstocks')} testID="nothere-xstocks" />
          <Button label="Go to your wallet" variant="ghost" onPress={() => router.replace('/')} testID="nothere-home" />
        </View>
      </Fill>
    </Screen>
  );
}
