import React from 'react';
import { ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Row, Screen, Text, space } from '@/ui';

const LINKS = [
  ['Wallet', '/profile'],
  ['Deposit', '/deposit'],
  ['Withdraw', '/send'],
  ['Activity', '/activity'],
  ['Notifications', '/notifications'],
  ['Settings', '/settings'],
  ['Device', '/pad'],
  ['All tools', '/tools'],
  ['Terms', '/legal/terms'],
  ['Privacy', '/legal/privacy'],
  ['Risk disclosure', '/legal/risk'],
] as const;
export default function You() {
  const router = useRouter();
  return (
    <Screen tabBar>
      <Text variant="screenTitle">You</Text>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: space.s16, paddingBottom: space.s26 }}
      >
        {LINKS.map(([label, href]) => (
          <Row
            key={href}
            title={label}
            secondary={label === 'Device' ? 'xorrpad · desk mode' : undefined}
            onPress={() => router.push(href as never)}
          />
        ))}
      </ScrollView>
    </Screen>
  );
}
