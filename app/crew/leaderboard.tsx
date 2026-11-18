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
import { ArtHero, HeaderBar, InlineError, LoadingRows, Panel, PanelRow, Screen, Text, space } from '@/ui';

const ART = require('../../assets/art/top-caller.png');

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
          <ArtHero art={ART} title="No callers ranked yet" line="The first caller whose call is copied tops the board." />
        )}
        <Panel padding={space.s8} style={{ paddingHorizontal: space.s16 }}>
          <PanelRow icon="users" label="Public crews" value="Find one to join" tone="muted" onPress={() => router.push('/crew')} />
        </Panel>
      </ScrollView>
    </Screen>
  );
}
