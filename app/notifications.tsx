/**
 * Which events are worth interrupting you for.
 *
 * The preferences table has been honoured by the push sender since it existed and had no screen, so
 * every kind was on and stayed on. That is a worse default than it sounds: a notification you
 * cannot turn off is one you learn to ignore, and the one that matters here — a trade your limits
 * refused — is the one you would then miss.
 *
 * The server owns the labels and the explanations, because it owns which kinds exist. Hardcoding
 * them here would let the list drift from what actually sends.
 */
import React, { useState } from 'react';
import { useDesktop } from '@/desktop/useDesktop';
import { WebSettings } from '@/web/settings/WebSettings';
import { ScrollView, View } from 'react-native';
import { useGoBack } from '@/nav/useGoBack';
import {
  ErrorState,
  Fill,
  HeaderBar,
  LoadingRows,
  Panel,
  PanelIcon,
  Screen,
  SwitchRow,
  Text,
  colors,
  size,
  space,
} from '@/ui';
import { useAsync } from '@/data/useAsync';
import { errorText } from '@/data/apiError';
import { system, type NotificationPref } from '@/data/system';
import { useRegisterDevice } from '@/notifications/useRegisterDevice';
import { ListRise } from '@/ui/ListRise';
import { Rise } from '@/ui/Rise';

function PhoneNotifications() {
  const goBack = useGoBack();
  const { data, loading, error, reload, settledAt } = useAsync(() => system.notificationPrefs(), []);
  /*
   * Whether this device can actually be reached.
   *
   * Four switches that decide which pushes to send are worth nothing if none can arrive, and that
   * failure used to exist only as a line in a console — the one place a user will never look. It
   * is the same "nothing versus not yet" problem as everywhere else in this app: a screen of
   * enabled toggles and a screen of enabled toggles on a device that never registered look
   * identical and mean opposite things.
   */
  const device = useRegisterDevice();

  /*
   * Local positions on top of the fetched list, so a toggle responds immediately rather than after
   * a round trip — and only for as long as the write has not failed.
   *
   * The write was fired and forgotten (`void system.setNotificationPref(...)`), so a refused or
   * failed save left the switch where the user put it while the executor went on sending, or not
   * sending, exactly as before. A failed write now puts the switch back and says why, as `/alerts`
   * does. Positions are kept against the read they were made on, so a reload shows the server's
   * word again.
   */
  const [pending, setPending] = useState<{ at: number | undefined; on: Record<string, boolean> }>({
    at: undefined,
    on: {},
  });
  const [saveError, setSaveError] = useState<string>();
  const enabledFor = (p: NotificationPref) =>
    (pending.at === settledAt ? pending.on[p.kind] : undefined) ?? p.enabled;

  async function save(p: NotificationPref, on: boolean) {
    setSaveError(undefined);
    setPending((s) => ({ at: settledAt, on: { ...(s.at === settledAt ? s.on : {}), [p.kind]: on } }));
    try {
      await system.setNotificationPref(p.kind, on);
    } catch (e) {
      setPending((s) => {
        const next = { ...s.on };
        delete next[p.kind];
        return { ...s, on: next };
      });
      setSaveError(`${p.label} did not save: ${errorText(e)}`);
    }
  }

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>
        <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Notifications</Text>} />
      </View>

      <Fill style={{ marginTop: space.s12, paddingHorizontal: space.gutter }}>
        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : loading && !data ? (
          <LoadingRows count={4} height={size.rowLg} />
        ) : !data ? null : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: space.s30 }}
          >
            {/*
              Stated before the switches, because it governs all of them. Web has no push token at
              all, which is a fact about the platform rather than a failure, and says so.
            */}
            {device && !device.ok ? (
              <Panel
                title={
                  device.reason === 'denied'
                    ? 'Notifications are turned off for this app'
                    : device.reason === 'unsupported'
                      ? 'This device cannot receive push'
                      : device.reason === 'unconfigured'
                        ? 'Push is not configured in this build'
                        : 'This device could not be registered'
                }
                mark={<PanelIcon name="warning" tone="muted" />}
                style={{ marginBottom: space.s14 }}
              >
                <Text variant="meta">{`${device.detail} Nothing below will arrive until that is fixed.`}</Text>
              </Panel>
            ) : null}

            {saveError ? (
              <Text variant="meta" color={colors.down} style={{ marginBottom: space.s10 }}>
                {saveError}
              </Text>
            ) : null}

            {/* Sanctum's settings card (2026-11-19): a section title over one grey card of switches. */}
            <Rise index={0}>
              <Text variant="section" style={{ marginBottom: space.s8 }}>
                What your agent tells you
              </Text>
            </Rise>
            <Rise index={1}>
              <Panel padding={space.s8} style={{ paddingHorizontal: space.s16 }}>
                {data.map((p, i) => (
                  <ListRise key={p.kind} index={i} from={1}>
                    <SwitchRow label={p.label} on={enabledFor(p)} caption={() => p.detail} onChange={(on) => void save(p, on)} />
                  </ListRise>
                ))}
              </Panel>
            </Rise>
            <Rise index={2}>
              <Text variant="footnote" color={colors.ink40} style={{ marginTop: space.s14, paddingHorizontal: space.s4 }}>
                {/*
                  Said out loud because it is the one people turn off first and regret. The trade that
                  did not happen is the one you need to hear about.
                */}
                Turn off &quot;a trade was stopped&quot; and a refused trade waits until you open the app.
              </Text>
            </Rise>
          </ScrollView>
        )}
      </Fill>
    </Screen>
  );
}

/** On a desktop window, this is a section of the Settings page (`src/web/settings`). */
export default function Notifications() {
  const desktop = useDesktop();
  return desktop ? <WebSettings section={'notifications'} /> : <PhoneNotifications />;
}
