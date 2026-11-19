/**
 * Before the phone asks (2026-11-13): what XORR would interrupt you for, in its own words, ahead of the one system
 * prompt iOS ever shows. Turning them on asks the phone and registers this device; Not now leaves it for Settings →
 * Notifications, which can ask again later. Shown once, after the tour, only while the phone has never been asked.
 *
 * What it lists is what the server sends (see /notifications for each kind and its switch). On a simulator a push token
 * cannot be made; the screen says so instead of pretending it worked.
 */
import React, { useState } from 'react';
import { Image, View } from 'react-native';
import { useRouter } from 'expo-router';
import { register } from '@/notifications';
import { Button, Fill, Screen, Text, colors, divider, space } from '@/ui';
import { Float } from '@/ui/Float';
import { GlassIcon, type GlassIconName } from '@/ui/GlassIcon';

const BELL_ART = require('../assets/art/notifications-bell.png');

/** The four kinds, as short labels (2026-11-20): what each one is for lives on /notifications, beside its switch. */
const WHAT: { icon: GlassIconName; title: string }[] = [
  { icon: 'document', title: 'An order filled' },
  { icon: 'shield', title: 'Your agent was stopped' },
  { icon: 'chat', title: 'A crew call landed' },
  { icon: 'bell', title: 'A price you set' },
];

export default function Notify() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <Screen>
      <Fill>
        <View style={{ flex: 1, justifyContent: 'center', gap: space.s16 }}>
          <Float style={{ alignSelf: 'center' }}>
            <Image source={BELL_ART} style={{ width: 132, height: 132 }} resizeMode="contain" accessibilityIgnoresInvertColors />
          </Float>
          <Text variant="title" align="center">
            Four things worth a buzz
          </Text>
          {/* Home's roomy rows on black: the glass mark and the label, a thin divider under each. */}
          <View style={{ marginTop: space.s8 }}>
            {WHAT.map((w) => (
              <View
                key={w.title}
                accessible
                accessibilityLabel={w.title}
                style={[{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.s12 }, divider]}
              >
                <GlassIcon name={w.icon} size={30} />
                <Text variant="body">{w.title}</Text>
              </View>
            ))}
          </View>
        </View>
      </Fill>
      <View style={{ gap: space.s10, paddingBottom: space.s12 }}>
        {note ? (
          <Text variant="meta" color={colors.ink55} align="center" accessibilityLiveRegion="polite">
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
            setNote(r.reason === 'denied' ? 'Off in the phone’s Settings' : `Not registered: ${r.detail}`);
          }}
        />
        {note ? null : <Button label="Not now" variant="ghost" onPress={leave} />}
      </View>
    </Screen>
  );
}
