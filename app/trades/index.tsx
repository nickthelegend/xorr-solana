/**
 * Trade history — every order you sent from XORR that the chain confirmed, newest first (2026-11-13).
 *
 * Each row is a booked fill (`GET /trade/fills`): what you did, on which venue, what it filled at and what it moved,
 * read back from the confirmed transaction. A row opens its receipt, which carries the Solscan link built from the
 * transaction's own signature. Distinct from Activity, which is what your agent decided. On a desktop window it is the
 * desktop trade history table.
 */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useDesktop } from '@/desktop/useDesktop';
import { useSignedOut } from '@/auth/useSignedOut';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { me, type Fill } from '@/data/me';
import { fillNotional, fillPrice, fillTitle } from '@/trade/fillText';
import { WebTrades } from '@/web/portfolio/WebTrades';
import {
  ArtHero,
  Button,
  ErrorState,
  HeaderBar,
  LoadingRows,
  Panel,
  PanelIcon,
  Press,
  Screen,
  SignInPrompt,
  Text,
  space,
} from '@/ui';
import { useRefreshControl } from '@/ui/useRefreshControl';
import { ListRise } from '@/ui/ListRise';

const EMPTY_ART = require('../../assets/art/empty-wallet.png');

export default function Trades() {
  return useDesktop() ? <WebTrades /> : <PhoneTrades />;
}

/** "Today", "Yesterday", "Mon, Nov 10": the day a group of fills landed on, in the reader's own clock. */
function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function PhoneTrades() {
  const router = useRouter();
  const goBack = useGoBack();
  const signedOut = useSignedOut();
  const fills = useAsync(() => me.fills(), []);
  useFreshOnReturn(fills);
  const refresh = useRefreshControl(fills.reload);
  const groups: { day: string; rows: Fill[] }[] = [];
  for (const f of fills.data?.fills ?? []) {
    const day = dayLabel(f.landedAt);
    const g = groups.at(-1);
    if (g?.day === day) g.rows.push(f);
    else groups.push({ day, rows: [f] });
  }
  return (
    <Screen>
      <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Trade history</Text>} />
      {signedOut ? (
        <SignInPrompt />
      ) : fills.error ? (
        <ErrorState error={fills.error} onRetry={fills.reload} />
      ) : fills.loading && !fills.data ? (
        <LoadingRows count={6} />
      ) : !groups.length ? (
        // Sanctum's empty sheet (2026-11-19): the art, one title, one line and the one thing to do.
        <ArtHero
          art={EMPTY_ART}
          title="No trades yet"
          line="Every order you send from XORR lands here once the chain confirms it, with its price, fees and transaction."
        >
          <Button label="Make a trade" onPress={() => router.push('/trade')} />
        </ArtHero>
      ) : (
        <ScrollView
          refreshControl={refresh.control}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingTop: space.s10, paddingBottom: space.s30, gap: space.s20 }}
        >
          {refresh.notice}
          {/* One grey card per day, a section title over it, like Settings' groups. */}
          {/* Each day's card arrives on the row beat, capped, so a long history is in place at once. */}
          {groups.map((g, i) => (
            <ListRise key={g.day} index={i} style={{ gap: space.s8 }}>
              <Text variant="section">{g.day}</Text>
              <Panel padding={space.s12} style={{ paddingHorizontal: space.s16 }}>
                {g.rows.map((f) => (
                  <Press
                    key={f.signature}
                    accessibilityRole="button"
                    accessibilityLabel={`${fillTitle(f)}, open the receipt`}
                    onPress={() => router.push({ pathname: '/position/[id]', params: { id: f.signature, kind: 'fill' } })}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 60 }}
                  >
                    <PanelIcon name="swap" size={36} />
                    <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                      <Text variant="rowTitle" numberOfLines={1}>
                        {fillTitle(f)}
                      </Text>
                      <Text variant="meta" numberOfLines={1}>
                        {`${f.venue.charAt(0).toUpperCase()}${f.venue.slice(1)} · ${new Date(f.landedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}${fillPrice(f) ? ` · at ${fillPrice(f)}` : ''}`}
                      </Text>
                    </View>
                    <Text variant="rowValue" figure="own">
                      {fillNotional(f) ?? '—'}
                    </Text>
                  </Press>
                ))}
              </Panel>
            </ListRise>
          ))}
        </ScrollView>
      )}
    </Screen>
  );
}
