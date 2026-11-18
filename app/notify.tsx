/**
 * Before the phone asks (2026-11-13): what XORR would interrupt you for, in its own words, ahead of the one system
 * prompt iOS ever shows. Turning them on asks the phone and registers this device; Not now leaves it for Settings →
 * Notifications, which can ask again later. Shown once, after the tour, only while the phone has never been asked.
 *
 * What it lists is what the server sends (see /notifications for each kind and its switch). On a simulator a push token
 * cannot be made; the screen says so instead of pretending it worked.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Icon, type IconName } from '@/design/Icon';
import { register } from '@/notifications';
import { Button, Emblem, Fill, Screen, SheetCard, Text, colors, radius, space } from '@/ui';

const WHAT: { icon: IconName; title: string; body: string }[] = [
  {
    icon: 'receipt',
    title: 'An order filled',
    body: 'With the price it filled at, the moment Solana confirms it.',
  },
  {
    icon: 'shield',
    title: 'Your agent was stopped',
    body: 'A trade your limits refused, so you hear it before you look.',
  },
  {
    icon: 'users',
    title: 'A crew call landed',
    body: 'From the crews you joined, ready to copy at your own size.',
  },
  {
    icon: 'bell',
    title: 'A price you set',
    body: 'Your alerts, above or below the level you picked.',
  },
];

export default function Notify() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <Screen>
      <Fill>
        <View style={{ flex: 1, justifyContent: 'center', gap: space.s22 }}>
          <Emblem icon="bell" size={64} style={{ alignSelf: 'center' }} />
          <View style={{ gap: space.s8 }}>
            <Text variant="onboardingTitle" align="center">
              Four things worth a buzz
            </Text>
            <Text variant="body" color={colors.ink55} align="center">
              Nothing else. Each one has its own switch in Settings.
            </Text>
          </View>
          <SheetCard padding={space.s16} style={{ gap: space.s16 }}>
            {WHAT.map((w) => (
              <View key={w.title} style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
                {/* Each buzz on its own tile, the same anatomy as a settings row, so the four read as a set. */}
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: radius.square,
                    backgroundColor: colors.control,
                    borderWidth: 1,
                    borderColor: colors.inputBorder,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name={w.icon} size={18} color={colors.ink} />
                </View>
                <View style={{ flex: 1, gap: space.s2 }}>
                  <Text variant="rowPrimary">{w.title}</Text>
                  <Text variant="secondarySm" color={colors.ink55}>
                    {w.body}
                  </Text>
                </View>
              </View>
            ))}
          </SheetCard>
        </View>
      </Fill>
      <View style={{ gap: space.s10, paddingBottom: space.s12 }}>
        {note ? (
          <Text
            variant="secondarySm"
            color={colors.ink55}
            align="center"
            accessibilityLiveRegion="polite"
          >
            {note}
          </Text>
        ) : null}
        <Button
          label={note ? 'Done' : 'Turn on notifications'}
          variant="accent"
          loading={busy}
          onPress={async () => {
            if (note) return leave();
            setBusy(true);
            const r = await register();
            setBusy(false);
            if (r.ok) return leave();
            setNote(
              r.reason === 'denied'
                ? 'Notifications are off. You can turn them on in the phone’s Settings any time.'
                : `Not registered: ${r.detail}`,
            );
          }}
        />
        {note ? null : <Button label="Not now" variant="ghost" onPress={leave} />}
      </View>
    </Screen>
  );
}
