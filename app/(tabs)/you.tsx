import React from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { repos } from '@/data';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { ErrorState, Row, Screen, Text, colors, space } from '@/ui';

const GROUPS = [
  {
    title: 'Wallet',
    links: [
      ['Deposit', '/deposit'],
      ['Withdraw', '/send'],
    ],
  },
  {
    title: 'Updates',
    links: [
      ['Activity', '/activity'],
      ['Notifications', '/notifications'],
    ],
  },
  {
    title: 'App',
    links: [
      ['Settings', '/settings'],
      ['Device', '/pad'],
      ['All tools', '/tools'],
    ],
  },
  {
    title: 'Legal',
    links: [
      ['Terms', '/legal/terms'],
      ['Privacy', '/legal/privacy'],
      ['Risk disclosure', '/legal/risk'],
    ],
  },
] as const;

export default function You() {
  const router = useRouter();
  const wallet = useAsync(() => repos.wallet.current(), []);
  useFreshOnReturn(wallet);
  return (
    <Screen tabBar testID="you-screen">
      <Text variant="screenTitle">You</Text>
      <ScrollView
        style={{ flex: 1, minHeight: 0 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: space.s16, paddingBottom: space.s26 }}
      >
        {GROUPS.map((group, i) => (
          <View key={group.title} style={{ marginTop: i ? space.s26 : 0 }}>
            <Text variant="cardTitle" style={{ marginBottom: space.s8 }}>
              {group.title}
            </Text>
            {i === 0 ? (
              <>
                <Row
                  title="Wallet"
                  secondary={
                    wallet.loading
                      ? 'Reading wallet…'
                      : wallet.error
                        ? 'Wallet unavailable'
                        : wallet.data
                          ? `${wallet.data.address.slice(0, 6)}…${wallet.data.address.slice(-6)} · Solana`
                          : 'Connect a wallet'
                  }
                  secondaryFigure="market"
                  onPress={() => router.push('/profile')}
                />
                {wallet.error ? <ErrorState error={wallet.error} onRetry={wallet.reload} /> : null}
              </>
            ) : null}
            {group.links.map(([label, href]) => (
              <Row
                key={href}
                title={label}
                secondary={label === 'Device' ? 'xorrpad · desk mode' : undefined}
                secondaryFigure="market"
                onPress={() => router.push(href as never)}
              />
            ))}
            {group.title === 'App' ? (
              <Text variant="footnote" color={colors.ink55} style={{ marginTop: space.s12 }}>
                XORR Pro · Subscription coming soon. No billing yet.
              </Text>
            ) : null}
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}
