/**
 * Pad through XORR Desktop: the pad sits on USB-C at the desk, and this phone links to the desk with the pairing code
 * the desk shows (Connect → Link your phone). Once linked: the desk's name, the pad behind it and when each was last
 * seen, all read from the desk itself (`GET /desk/connection`, `GET /desk/link`).
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useGoBack } from '@/nav/useGoBack';
import { usePad } from '@/pad/usePad';
import { DesktopGlyph } from '@/pad/PadGlyphs';
import { deskHost, parseDeskCode } from '@/pad/deskCode';
import type { DeskPad } from '@/data/padDeskInfo';
import { Button, DetailRow, HeaderBar, Press, Screen, Text, border, colors, radius, space, typeScale } from '@/ui';

export default function PadDesktop() {
  const pad = usePad();
  const goBack = useGoBack('/pad');
  return (
    <Screen>
      <HeaderBar onBack={goBack} title={<Text variant="screenTitle">XORR Desktop</Text>} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, gap: space.s18, paddingTop: space.s18, paddingBottom: space.s30 }}
      >
        {pad.url ? <Linked /> : <LinkDesk />}
      </ScrollView>
    </Screen>
  );
}

function Hero({ title, line }: { title: string; line?: string }) {
  return (
    <View style={{ alignItems: 'center', gap: space.s10, paddingTop: space.s20 }}>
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
        <DesktopGlyph size={30} />
      </View>
      <Text variant="titleLg" align="center" numberOfLines={2}>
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

/** design.md §4: the content region takes the height and the footer sits under it, with no spacer between. */
function Footed({ footer, children }: { footer: React.ReactNode; children: React.ReactNode }) {
  return (
    <View style={{ flex: 1, gap: space.s18 }}>
      <View style={{ flex: 1, gap: space.s18 }}>{children}</View>
      {footer}
    </View>
  );
}

function LinkDesk() {
  const pad = usePad();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const link = async () => {
    setError(undefined);
    let settings;
    try {
      settings = parseDeskCode(code);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Setup required: the pairing code from XORR Desktop');
      return;
    }
    setSaving(true);
    try {
      await pad.save(settings);
      setCode('');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Footed footer={<Button label="Link desk" variant="primary" loading={saving} disabled={!code.trim()} onPress={link} />}>
      <Hero title="Link your desk" line="Pad on USB-C at the desk, this phone linked to it." />
      <View>
        <DetailRow label="Open" value="XORR Desktop › Connect" />
        <DetailRow label="Copy" value="Link your phone › Copy code" />
      </View>
      <View style={{ gap: space.s8 }}>
        <Text variant="secondary" color={colors.ink55}>
          Pairing code
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
          <TextInput
            testID="desk-code"
            accessibilityLabel="Pairing code"
            value={code}
            onChangeText={(value) => {
              setCode(value);
              setError(undefined);
            }}
            placeholder="Paste the code from XORR Desktop"
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            placeholderTextColor={colors.ink38}
            style={[
              typeScale.body,
              border.input,
              {
                flex: 1,
                color: colors.ink,
                backgroundColor: colors.inputBg,
                borderRadius: radius.tile,
                padding: space.s14,
              },
            ]}
          />
          <Press
            testID="desk-code-paste"
            onPress={async () => {
              const pasted = await Clipboard.getStringAsync().catch(() => '');
              if (pasted) {
                setCode(pasted.trim());
                setError(undefined);
              }
            }}
            accessibilityRole="button"
            accessibilityLabel="Paste pairing code"
            style={{
              height: 50,
              paddingHorizontal: space.s16,
              borderRadius: radius.tile,
              backgroundColor: colors.control,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text variant="control">Paste</Text>
          </Press>
        </View>
        {error || pad.error ? (
          <Text variant="secondary" color={colors.down} accessibilityLiveRegion="polite">
            {error ?? pad.error}
          </Text>
        ) : null}
      </View>
    </Footed>
  );
}

/** "just now", "42 s ago", "3 min ago", or the clock time for anything older than an hour. */
function ago(at: number | null | undefined, now: number): string {
  if (!at) return '—';
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 5) return 'Just now';
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function padName(p: DeskPad): string {
  return `xorrpad · ${p.device.replace(/[^A-Za-z0-9]/g, '').slice(-4).toUpperCase()}`;
}

const LINKS: Record<string, string> = { usb: 'USB-C', ble: 'Bluetooth', wifi: 'Wi-Fi', tcp: 'Network' };

function Linked() {
  const pad = usePad();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const linked = pad.desk === 'connected';
  const info = pad.deskInfo;
  const behind = info?.pads[0];
  const problem = pad.deskInfoError ?? (pad.desk.startsWith('Setup required') ? pad.desk : undefined);
  const waiting = Object.values(pad.queue.signals).filter((s) => s.state === 'awaiting').length;
  return (
    <Footed footer={<Button label="Forget desk" variant="secondary" onPress={() => void pad.forget()} />}>
      <Hero title={info?.host ?? deskHost(pad.url)} line={linked ? 'Linked' : pad.desk === 'connecting' ? 'Linking…' : 'Not reachable'} />
      <View>
        <DetailRow label="Address" value={deskHost(pad.url)} />
        <DetailRow label="Desk last seen" value={ago(info?.checkedAt, now)} />
        <DetailRow
          label="Pad"
          value={behind ? `${padName(behind)} · ${LINKS[behind.link] ?? behind.link}` : info ? 'No pad on the desk' : problem ? '—' : 'Reading…'}
        />
        {behind ? <DetailRow label="Pad last seen" value={ago(behind.lastSeen, now)} /> : null}
        {behind?.firmware ? <DetailRow label="Firmware" value={behind.firmware} /> : null}
        <DetailRow label="Signals waiting" value={linked ? String(waiting) : '—'} />
      </View>
      {problem ? (
        <Text variant="secondary" color={colors.down} accessibilityLiveRegion="polite">
          {problem}
        </Text>
      ) : null}
    </Footed>
  );
}
