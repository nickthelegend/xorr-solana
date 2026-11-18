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
  Panel,
  PanelIcon,
  PanelRow,
  Screen,
  Text,
  colors,
  size,
  space,
} from '@/ui';
import { Icon } from '@/design/Icon';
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
            {/* Sanctum's security sheet (2026-11-19): the state, big and plain, before any detail. */}
            <View style={{ alignItems: 'center', gap: space.s10, paddingVertical: space.s20 }}>
              <View
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: 32,
                  backgroundColor: colors.control,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name={top.tone === 'up' ? 'check' : 'warning'} size={28} color={toneColor(top.tone)} strokeWidth={2.4} />
              </View>
              <Text variant="title" align="center">
                {top.title}
              </Text>
              <Text variant="body" color={colors.ink55} align="center" style={{ maxWidth: 320 }}>
                {top.detail}
              </Text>
            </View>

            <Panel title="Services" mark={<PanelIcon name="pulse" />}>
              {parts.map((p) => (
                <PartRow key={p.key} part={p} />
              ))}
            </Panel>

            <Panel>
              <PanelRow label="Network" value={chainWords(d.chain)} />
              <PanelRow label="Server version" value={versionWords(d.version)} />
              <PanelRow label="Last checked" value={checkedAt ? checkedAgo(checkedAt, now) : 'Checking…'} />
            </Panel>

            <Panel padding={space.s8} style={{ paddingHorizontal: space.s16 }}>
              <PanelRow icon="activity" label="Technical details" value="Every check" tone="muted" onPress={() => router.push('/system')} />
            </Panel>
            <Text variant="meta" color={colors.ink38} align="center">
              Pull down to check again.
            </Text>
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
    <View style={{ paddingVertical: space.s10, gap: space.s2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
        <Dot tone={part.tone} />
        <Text variant="rowTitle" numberOfLines={1} style={{ flex: 1 }}>
          {part.title}
        </Text>
        <Text variant="meta" color={part.tone === 'up' ? colors.ink55 : toneColor(part.tone)}>
          {part.words}
        </Text>
      </View>
      <Text variant="meta" color={colors.ink45} numberOfLines={2} style={{ marginLeft: DOT + space.s10 }}>
        {part.what}
      </Text>
    </View>
  );
}

export default function ServiceStatus() {
  const desktop = useDesktop();
  return desktop ? <WebSettings section={'status'} /> : <PhoneServiceStatus />;
}
