/**
 * Top callers — `/crew/leaderboard` (2026-11-13): the callers people copy most in public crews, each opening their
 * profile, and the way to every public crew. On a desktop window the leaderboard sits beside every public crew
 * (`src/web/crews/WebCrewBoard.tsx`).
 */
import React from 'react';
import { ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { useDesktop } from '@/desktop/useDesktop';
import { useGoBack } from '@/nav/useGoBack';
import { useCachedAsync } from '@/data/cache';
import { crewApi } from '@/crew/api';
import { LeaderList } from '@/crew/LeaderList';
import { WebCrewBoard } from '@/web/crews/WebCrewBoard';
import { EmptyState, HeaderBar, InlineError, LoadingRows, NavRow, Screen, Text, space } from '@/ui';

export default function CrewLeaderboard() {
  return useDesktop() ? <WebCrewBoard /> : <PhoneLeaderboard />;
}

function PhoneLeaderboard() {
  const router = useRouter();
  const back = useGoBack();
  const leaders = useCachedAsync('crews:leaders', () => crewApi.leaderboard(), []);
  return (
    <Screen>
      <HeaderBar onBack={back} title={<Text variant="screenTitle">Top callers</Text>} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: space.s14, paddingBottom: space.s30, gap: space.s18 }}
      >
        {leaders.error ? (
          <InlineError error={leaders.error} onRetry={leaders.reload} />
        ) : leaders.loading ? (
          <LoadingRows count={6} />
        ) : leaders.data?.leaders.length ? (
          <LeaderList leaders={leaders.data.leaders} />
        ) : (
          <EmptyState text="No calls copied yet. The first caller whose call is copied tops the board." />
        )}
        <NavRow icon="users" title="Public crews" detail="Find one to join" onPress={() => router.push('/crew')} />
      </ScrollView>
    </Screen>
  );
}
