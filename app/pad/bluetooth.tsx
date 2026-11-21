/**
 * Pad over Bluetooth: turn the radio on → the pads nearby with their signal → pairing (the six digits on the pad's
 * screen, typed where the phone asks) → connected, with a key test that lights each cap as it goes down on the pad.
 *
 * Every state is the radio's own. A phone without Bluetooth (the simulator) says so; nothing is listed that the radio
 * did not hear.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { usePad } from '@/pad/usePad';
import { BluetoothGlyph, SignalBars } from '@/pad/PadGlyphs';
import { padLabel, signalBars, type FoundPad } from '@/pad/scanList';
import { PAD_ROWS, isLit, type PadKey } from '@/pad/keyTest';
import { Button, DetailRow, HeaderBar, Press, Screen, Text, colors, divider, radius, size, space } from '@/ui';

export default function PadBluetooth() {
  const pad = usePad();
  const goBack = useGoBack('/pad');
  const link = pad.link.state;
  const { scan, stopScan } = pad;

  // Listen while this screen is open; a pad already paired stays connected after it closes.
  useEffect(() => {
    void scan();
    return () => void stopScan();
  }, [scan, stopScan]);

  const view =
    link === 'connected' || link === 'pairing' || link === 'connecting'
      ? link
      : pad.radio === 'on'
        ? 'scanning'
        : pad.radio === 'idle'
          ? 'checking'
          : pad.radio;

  return (
    <Screen>
      <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Bluetooth</Text>} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1, gap: space.s18, paddingTop: space.s18, paddingBottom: space.s30 }}
      >
        {view === 'checking' ? <Checking /> : null}
        {view === 'unavailable' ? <Unavailable /> : null}
        {view === 'unauthorized' ? (
          <Ask
            title="Allow Bluetooth"
            line="XORR finds your pad over Bluetooth."
            action="Open Settings"
            onPress={() => void Linking.openSettings()}
          />
        ) : null}
        {view === 'off' ? (
          <Ask title="Turn on Bluetooth" line="In Control Center or Settings." action="Try again" onPress={() => void scan()} />
        ) : null}
        {view === 'scanning' ? (
          <Nearby
            found={pad.found}
            searching={link === 'scanning'}
            error={pad.link.error}
            onChoose={pad.choose}
            onSearch={() => void scan()}
          />
        ) : null}
        {view === 'connecting' ? <Connecting name={pad.link.device ?? 'xorrpad'} /> : null}
        {view === 'pairing' ? <Pairing name={pad.link.device ?? 'xorrpad'} onCancel={pad.disconnect} /> : null}
        {view === 'connected' ? <Connected /> : null}
      </ScrollView>
    </Screen>
  );
}

function Hero({ title, line, children }: { title: string; line?: string; children?: React.ReactNode }) {
  return (
    <View style={{ alignItems: 'center', gap: space.s10, paddingTop: space.s30 }}>
      <View
        style={{
          width: 72,
          height: 72,
          borderRadius: 36,
          backgroundColor: colors.surfaceAlt,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: space.s6,
        }}
      >
        {children ?? <BluetoothGlyph size={30} />}
      </View>
      <Text variant="titleLg" align="center">
        {title}
      </Text>
      {line ? (
        <Text variant="secondary" color={colors.ink55} align="center">
          {line}
        </Text>
      ) : null}
    </View>
  );
}

function Checking() {
  return (
    <Hero title="Checking Bluetooth">
      <ActivityIndicator color={colors.ink} />
    </Hero>
  );
}

/** design.md §4: the content region takes the height and the footer sits under it, with no spacer between. */
function Footed({ gap = space.s18, footer, children }: { gap?: number; footer?: React.ReactNode; children: React.ReactNode }) {
  return (
    <View style={{ flex: 1, gap: space.s18 }}>
      <View style={{ flex: 1, gap }}>{children}</View>
      {footer}
    </View>
  );
}

function Unavailable() {
  const router = useRouter();
  return (
    <Footed footer={<Button label="Use XORR Desktop" variant="secondary" onPress={() => router.replace('/pad/desktop')} />}>
      <Hero title="Bluetooth isn’t available on this device" line="Pair from a phone with Bluetooth, or use XORR Desktop." />
    </Footed>
  );
}

function Ask({ title, line, action, onPress }: { title: string; line: string; action: string; onPress: () => void }) {
  return (
    <Footed footer={<Button label={action} variant="primary" onPress={onPress} />}>
      <Hero title={title} line={line} />
    </Footed>
  );
}

function Nearby({
  found,
  searching,
  error,
  onChoose,
  onSearch,
}: {
  found: FoundPad[];
  searching: boolean;
  error?: string;
  onChoose: (id: string) => Promise<void>;
  onSearch: () => void;
}) {
  return (
    <Footed gap={space.s8} footer={searching ? null : <Button label="Search again" variant="primary" onPress={onSearch} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
        <Text variant="section" style={{ flex: 1 }}>
          Nearby pads
        </Text>
        {searching ? <ActivityIndicator size="small" color={colors.ink45} /> : null}
      </View>
      {found.length ? (
        <View>
          {found.map((pad, i) => (
            <Press
              key={pad.id}
              testID={`pad-found-${i}`}
              onPress={() => void onChoose(pad.id)}
              accessibilityRole="button"
              accessibilityLabel={`${padLabel(pad)}, signal ${pad.rssi ?? 'unknown'} dBm`}
              style={[
                { minHeight: size.row, flexDirection: 'row', alignItems: 'center', gap: space.s12 },
                i === found.length - 1 ? null : divider,
              ]}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: colors.control,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <BluetoothGlyph size={17} />
              </View>
              <Text variant="rowPrimary" numberOfLines={1} style={{ flex: 1 }}>
                {padLabel(pad)}
              </Text>
              <Text variant="secondarySm" color={colors.ink45}>
                {pad.rssi === null ? '—' : `${pad.rssi} dBm`}
              </Text>
              <SignalBars bars={signalBars(pad.rssi)} />
            </Press>
          ))}
        </View>
      ) : (
        <Text variant="secondary" color={colors.ink45}>
          No pad heard yet. Plug yours into USB-C power.
        </Text>
      )}
      {error ? (
        <Text variant="secondary" color={colors.down} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </Footed>
  );
}

function Connecting({ name }: { name: string }) {
  return (
    <Hero title={`Connecting to ${name}`}>
      <ActivityIndicator color={colors.ink} />
    </Hero>
  );
}

function Pairing({ name, onCancel }: { name: string; onCancel: () => Promise<void> }) {
  return (
    <Footed footer={<Button label="Cancel" variant="secondary" onPress={() => void onCancel()} />}>
      <Hero title="Enter the code on your pad" line="Your phone asks for the six digits the pad shows." />
      <View>
        <DetailRow label="Pad" value={name} />
        <DetailRow label="On the pad" value="PAIR · ENTER CODE" />
      </View>
    </Footed>
  );
}

function Connected() {
  const pad = usePad();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 150);
    return () => clearInterval(timer);
  }, []);
  const last = Object.entries(pad.presses).sort((a, b) => b[1] - a[1])[0];
  return (
    <Footed gap={space.s22} footer={<Button label="Disconnect pad" variant="secondary" onPress={() => void pad.disconnect()} />}>
      <View>
        <DetailRow label="Pad" value={pad.link.device ?? 'xorrpad'} />
        <DetailRow label="Firmware" value={pad.link.firmware ?? 'Reading…'} />
        <DetailRow
          label="Signal"
          value={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
              <Text variant="rowPrimary">{pad.link.rssi == null ? '—' : `${pad.link.rssi} dBm`}</Text>
              <SignalBars bars={signalBars(pad.link.rssi)} />
            </View>
          }
        />
        <DetailRow label="Desk relay" value={pad.relay === 'connected' ? 'Relaying' : pad.relay === 'disconnected' ? 'Off' : pad.relay} />
      </View>
      <View style={{ gap: space.s12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text variant="section" style={{ flex: 1 }}>
            Key test
          </Text>
          <Text variant="secondarySm" color={colors.ink45}>
            {last ? `Last: ${last[0].toUpperCase()}` : 'Press any key'}
          </Text>
        </View>
        <KeyGrid presses={pad.presses} now={now} />
      </View>
    </Footed>
  );
}

/** The pad's caps as seen from the front, back row first; a cap lights for a moment when its key goes down. */
function KeyGrid({ presses, now }: { presses: Record<string, number>; now: number }) {
  return (
    <View style={{ gap: space.s8 }} accessibilityLabel="Pad keys">
      {PAD_ROWS.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {row.map((key, c) => (key ? <Cap key={key.action} padKey={key} lit={isLit(key.action, presses, now)} /> : <Knob key={`knob-${c}`} />))}
        </View>
      ))}
    </View>
  );
}

function Cap({ padKey, lit }: { padKey: PadKey; lit: boolean }) {
  return (
    <View
      accessibilityLabel={`${padKey.label}${lit ? ', pressed' : ''}`}
      style={{
        width: '23.5%',
        height: 46,
        borderRadius: radius.tile - 4,
        backgroundColor: lit ? colors.accent : colors.control,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text variant="footnoteSm" color={lit ? colors.accentInk : colors.ink55} numberOfLines={1}>
        {padKey.label}
      </Text>
    </View>
  );
}

function Knob() {
  return (
    <View style={{ width: '23.5%', height: 46, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surfaceAlt }} />
    </View>
  );
}
