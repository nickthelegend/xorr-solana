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
 *
 * 2026-11-20 (Home's look): a switch row is its label and the switch, on black with a thin divider. What each kind is
 * for, and why "a trade was stopped" is worth keeping on, sit behind the (i) beside the heading.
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
  InfoButton,
  InfoSheet,
  LoadingRows,
  Screen,
  Switch,
  Text,
  colors,
  divider,
  size,
  space,
} from '@/ui';
import { Icon } from '@/design/Icon';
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
  /** Which explanation is open: what each kind is for, or why this device cannot be reached. */
  const [info, setInfo] = useState<'kinds' | 'device' | null>(null);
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
              <View style={[{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.s12, marginBottom: space.s8 }, divider]}>
                <Icon name="warning" size={18} color={colors.warn} />
                <Text variant="body" numberOfLines={2} style={{ flex: 1 }}>
                  {device.reason === 'denied'
                    ? 'Turned off for this app'
                    : device.reason === 'unsupported'
                      ? 'This device can’t receive push'
                      : device.reason === 'unconfigured'
                        ? 'Push isn’t set up in this build'
                        : 'This device didn’t register'}
                </Text>
                <InfoButton accessibilityLabel="Why notifications won’t arrive" onPress={() => setInfo('device')} />
              </View>
            ) : null}

            {saveError ? (
              <Text variant="meta" color={colors.down} style={{ marginBottom: space.s10 }}>
                {saveError}
              </Text>
            ) : null}

            {/* A section heading over switch rows on black (2026-11-20, Home's look); what each is for is behind the (i). */}
            <Rise index={0} style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8, minHeight: size.headerButton }}>
              <Text variant="section" style={{ flex: 1 }}>
                What your agent tells you
              </Text>
              <InfoButton accessibilityLabel="What each notification is for" onPress={() => setInfo('kinds')} />
            </Rise>
            <Rise index={1}>
              {data.map((p, i) => (
                <ListRise key={p.kind} index={i} from={1}>
                  <View style={[{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.s12 }, divider]}>
                    <Text variant="body" numberOfLines={2} style={{ flex: 1 }}>
                      {p.label}
                    </Text>
                    <Switch on={enabledFor(p)} onChange={(on) => void save(p, on)} accessibilityLabel={p.label} />
                  </View>
                </ListRise>
              ))}
            </Rise>
          </ScrollView>
        )}
      </Fill>
      <InfoSheet
        visible={info === 'kinds'}
        title="What your agent tells you"
        lines={[
          ...(data ?? []).map((p) => `${p.label}: ${p.detail}`),
          // Said because it is the one people turn off first and regret: the trade that did not happen is the one to hear about.
          'Turn off "a trade was stopped" and a refused trade waits until you open the app.',
        ]}
        onClose={() => setInfo(null)}
      />
      <InfoSheet
        visible={info === 'device'}
        title="Notifications won’t arrive"
        lines={device && !device.ok ? [device.detail, 'Nothing here will arrive until that is fixed.'] : []}
        onClose={() => setInfo(null)}
      />
    </Screen>
  );
}

/** On a desktop window, this is a section of the Settings page (`src/web/settings`). */
export default function Notifications() {
  const desktop = useDesktop();
  return desktop ? <WebSettings section={'notifications'} /> : <PhoneNotifications />;
}
