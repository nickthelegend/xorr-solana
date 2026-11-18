/**
 * A trader's profile — `/u/<wallet>` (2026-11-13; since 2026-11-19 the shared `ProfileView`).
 *
 * Who is this caller, and are their calls any good? Their public calls, each with the live move since it was posted in
 * the caller's favour, how many times their calls were copied and by how many people, and the crews they are in. Only
 * what the reader could already see in a room (`GET /traders/:wallet`): public crews and the reader's own.
 *
 * "Up since posted" is today's price against each call's entry, live, never a stored outcome: a call that was right
 * last week and is under water now reads as under water. Opened from a crew's members, a call's caller and the
 * leaderboard. On a desktop window it is the desktop profile page.
 */
import React from 'react';
import { ScrollView } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useDesktop } from '@/desktop/useDesktop';
import { useStore } from '@/state/store';
import { ProfileView } from '@/profile/ProfileView';
import { WebTrader } from '@/web/crews/WebTrader';
import { HeaderBar, Screen, Text, space } from '@/ui';

export default function TraderProfileScreen() {
  const { wallet } = useLocalSearchParams<{ wallet: string }>();
  const desktop = useDesktop();
  return desktop ? <WebTrader wallet={String(wallet ?? '')} /> : <PhoneTrader wallet={String(wallet ?? '')} />;
}

/**
 * The same profile screen as your own (2026-11-19): `ProfileView`, read by wallet. Opened on your own wallet it is your
 * page, with Edit profile.
 */
function PhoneTrader({ wallet }: { wallet: string }) {
  const goBack = useGoBack();
  const mine = useStore((s) => s.wallet?.address);
  return (
    <Screen>
      <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Profile</Text>} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: space.s12, paddingBottom: space.s30 }}>
        <ProfileView wallet={wallet} isMe={!!mine && mine === wallet} />
      </ScrollView>
    </Screen>
  );
}
