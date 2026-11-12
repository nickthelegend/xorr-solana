import React from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Screen, Text, colors, space } from '@/ui';

/** A missing public configuration must not leave a blank app or mount wallet effects. */
export function SetupRequired() {
  return (
    <SafeAreaProvider>
      <Screen testID="runtime-setup-required">
        <ScrollView contentContainerStyle={{ gap: space.s16, paddingVertical: space.s26 }}>
          <Text variant="screenTitle">Sign-in is not configured</Text>
          <Text variant="body" color={colors.ink65}>
            This build needs sign-in setup before you can open your wallet or trade.
          </Text>
          <Text variant="secondary" selectable>
            Setup required: EXPO_PUBLIC_PRIVY_APP_ID
          </Text>
          <Text variant="secondary" color={colors.ink65}>
            Configure the public Privy app ID and restart this build, then sign in with your wallet.
          </Text>
        </ScrollView>
      </Screen>
    </SafeAreaProvider>
  );
}
