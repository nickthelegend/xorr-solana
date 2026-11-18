/**
 * System status, in plain words: is XORR working right now, and if not, which part.
 *
 * At `/service-status`, not `/status`: Expo's dev server answers `/status` itself (see `app/system.tsx`), so a screen
 * there never reaches the router in development. `/system` is the engineer's view of the same `/health` report, with
 * probe names and latencies; this one says what each part does for you and whether it is working. Read from the
 * public `/health`, so it works signed out and while the beta gate is up.
 */
import React from 'react';
import { useDesktop } from '@/desktop/useDesktop';
import { WebSettings } from '@/web/settings/WebSettings';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { beta } from '@/data/beta';
import { useAsync } from '@/data/useAsync';
import { useGoBack } from '@/nav/useGoBack';
import { useNow } from '@/state/useNow';
import { chainWords, checkedAgo, headline, plainPart, versionWords, type PlainPart, type Tone } from '@/beta/status';
import {
  ErrorState,
  HeaderBar,
  LoadingRows,
  NavRow,
  Screen,
  SheetCard,
  Text,
  colors,
  radius,
  size,
  space,
} from '@/ui';
import { useRefreshControl } from '@/ui/useRefreshControl';

const DOT = 10;

function toneColor(tone: Tone): string {
  return tone === 'up' ? colors.accent : tone === 'down' ? colors.down : colors.warn;
}

function PhoneServiceStatus() {
  const router = useRouter();
  const back = useGoBack();
  // When the answer arrived, measured here: the report itself carries no time of its own.
  const health = useAsync(async () => ({ report: await beta.status(), at: Date.now() }), []);
  const refresh = useRefreshControl(health.reload);
  const now = useNow(15_000);
  const d = health.data?.report;
  const checkedAt = health.data?.at;
  const top = d ? headline(d) : null;
  const parts = d ? d.dependencies.map(plainPart) : [];

  return (
    <Screen testID="service-status-screen">
      <HeaderBar onBack={back} title={<Text variant="screenTitle">System status</Text>} />
      <ScrollView
        refreshControl={refresh.control}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s12, paddingTop: space.s16, paddingBottom: space.s30 }}
      >
        {refresh.notice}
        {health.error && !d ? (
          <ErrorState error={health.error} onRetry={health.reload} />
        ) : !d || !top ? (
          <LoadingRows count={5} height={size.row} />
        ) : (
          <>
            <SheetCard padding={space.s18} style={{ gap: space.s8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
                <Dot tone={top.tone} />
                <Text variant="cardTitleLg" style={{ flex: 1 }}>
                  {top.title}
                </Text>
              </View>
              <Text variant="secondary" color={colors.ink55}>
                {top.detail}
              </Text>
            </SheetCard>

            {parts.map((p) => (
              <PartRow key={p.key} part={p} />
            ))}

            <SheetCard padding={space.s16} style={{ gap: space.s10 }}>
              <Fact label="Network" value={chainWords(d.chain)} />
              <Fact label="Server version" value={versionWords(d.version)} />
              <Fact label="Last checked" value={checkedAt ? checkedAgo(checkedAt, now) : 'Checking…'} />
            </SheetCard>
            <Text variant="footnote" color={colors.ink38} align="center">
              Pull down to check again.
            </Text>
            <NavRow
              icon="activity"
              title="Technical details"
              detail="Every check, with timings"
              onPress={() => router.push('/system')}
            />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function Dot({ tone }: { tone: Tone }) {
  return <View style={{ width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: toneColor(tone) }} />;
}

function PartRow({ part }: { part: PlainPart }) {
  return (
    <SheetCard padding={space.s14} borderRadius={radius.panel} style={{ gap: space.s4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
        <Dot tone={part.tone} />
        <Text variant="rowPrimary" style={{ flex: 1 }}>
          {part.title}
        </Text>
        <Text variant="secondarySm" color={part.tone === 'up' ? colors.ink55 : toneColor(part.tone)}>
          {part.words}
        </Text>
      </View>
      <Text variant="secondarySm" color={colors.ink45} style={{ marginLeft: DOT + space.s10 }}>
        {part.what}
      </Text>
    </SheetCard>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.s12 }}>
      <Text variant="secondary" color={colors.ink55}>
        {label}
      </Text>
      <Text variant="secondary" style={{ flexShrink: 1, textAlign: 'right' }}>
        {value}
      </Text>
    </View>
  );
}

/** On a desktop window, this is a section of the Settings page (`src/web/settings`). */
export default function ServiceStatus() {
  const desktop = useDesktop();
  return desktop ? <WebSettings section={'status'} /> : <PhoneServiceStatus />;
}
