/**
 * xorrpad — XORR's hardware. Connect the pad over Bluetooth, link the desk, and answer the trade signals it raises.
 *
 * The hero is a true render of the pad's CAD (xorrpad repo, desk/app/public/media/pad, "not photographs or generated
 * geometry"). Every state comes from the real link: a phone without Bluetooth (the simulator, the web) says so rather
 * than pretending to search.
 */
import React, { useEffect, useState } from 'react';
import { Linking, ScrollView, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { usePad } from '@/pad/usePad';
import { canAnswer, isReceipt, type Signal } from '@/pad/signals';
import { Icon } from '@/design/Icon';
import {
  BackButton,
  Button,
  DetailRow,
  MiniBadge,
  Screen,
  Sheet,
  SheetCard,
  Text,
  border,
  colors,
  radius,
  space,
  typeScale,
} from '@/ui';

const HERO = require('../../assets/pad/xorrpad-hero.png');

const LINK_LABEL = {
  disconnected: 'Not connected',
  scanning: 'Searching…',
  connecting: 'Connecting…',
  connected: 'Connected',
} as const;

export default function Pad() {
  const pad = usePad();
  const router = useRouter();
  const [deskOpen, setDeskOpen] = useState(false);
  /** Between the tap and the radio answering, which can take seconds; the link has no state for it yet. */
  const [checking, setChecking] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const params = useLocalSearchParams<{ signal?: string }>();
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const signals = Object.values(pad.queue.signals).sort((a, b) =>
    a.id === params.signal ? -1 : b.id === params.signal ? 1 : b.expiresAt - a.expiresAt,
  );
  const state = pad.link.state;
  const connected = state === 'connected';
  const busy = checking || state === 'scanning' || state === 'connecting';
  const dot = connected ? colors.accent : busy ? colors.warn : colors.ink38;

  return (
    <Screen tabBar>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
        <BackButton onPress={() => router.navigate('/you')} />
        <Text variant="screenTitle" style={{ flex: 1 }}>
          xorrpad
        </Text>
        <View
          accessibilityLiveRegion="polite"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.s6,
            paddingHorizontal: space.s10,
            height: 30,
            borderRadius: radius.full,
            backgroundColor: colors.surfaceAlt,
          }}
        >
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dot }} />
          <Text variant="secondarySm" color={colors.ink70}>
            {checking && state === 'disconnected' ? 'Checking Bluetooth…' : LINK_LABEL[state]}
          </Text>
        </View>
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s18, paddingTop: space.s10, paddingBottom: space.s30 }}
      >
        <View style={{ alignItems: 'center' }}>
          <Image
            source={HERO}
            accessibilityLabel="xorrpad, rendered from its CAD"
            style={{ width: '100%', aspectRatio: 4 / 3, marginTop: -space.s20, marginBottom: space.s8 }}
            contentFit="contain"
          />
          <Text variant="titleLg" align="center">
            {connected ? 'Your desk, in your hands' : 'Trade with real keys'}
          </Text>
          <Text variant="body" color={colors.ink55} align="center" style={{ marginTop: space.s6 }}>
            {connected
              ? 'Signals land on the pad. Accept or refuse with a key; you still sign every trade.'
              : 'Pair the pad and every XORR signal shows up on its screen, ready for one key press.'}
          </Text>
        </View>

        {connected ? (
          <SheetCard padding={space.s16} style={{ gap: space.s4 }}>
            <DetailRow label="Device" value={pad.link.device ?? 'xorrpad'} />
            <DetailRow label="Firmware" value={pad.link.firmware ?? 'Reading…'} />
            <DetailRow label="Power" value="USB-C" />
            <DetailRow label="Desk relay" value={pad.relay} />
          </SheetCard>
        ) : (
          <View style={{ gap: space.s10 }}>
            {[
              ['1', 'Plug the pad into USB-C power'],
              ['2', 'Keep this phone within a few metres'],
              ['3', 'Tap Connect and pick your pad'],
            ].map(([n, t]) => (
              <View key={n} style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
                <View
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    backgroundColor: colors.surfaceAlt,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text variant="control" color={colors.ink70}>
                    {n}
                  </Text>
                </View>
                <Text variant="body" color={colors.ink70}>
                  {t}
                </Text>
              </View>
            ))}
          </View>
        )}

        {pad.link.error ? (
          <SheetCard
            padding={space.s14}
            style={{ flexDirection: 'row', gap: space.s10, alignItems: 'center' }}
          >
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.warn }} />
            <Text variant="secondary" color={colors.ink70} style={{ flex: 1 }}>
              {pad.link.error}
            </Text>
          </SheetCard>
        ) : null}

        <Button
          label={connected ? 'Disconnect pad' : 'Connect xorrpad'}
          variant={connected ? 'ghost' : 'accent'}
          loading={busy}
          onPress={
            connected
              ? pad.disconnect
              : async () => {
                  setChecking(true);
                  try {
                    await pad.pair();
                  } finally {
                    setChecking(false);
                  }
                }
          }
        />

        <DetailRow
          label="Desk link"
          value={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
              <Text variant="rowPrimary">{pad.url ? pad.desk : 'Not set up'}</Text>
            </View>
          }
          onPress={() => setDeskOpen(true)}
        />

        <View style={{ gap: space.s10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text variant="cardTitle" style={{ flex: 1 }}>
              Signals
            </Text>
            {signals.length ? <MiniBadge label={String(signals.length)} /> : null}
          </View>
          {!signals.length ? (
            <Text variant="secondary" color={colors.ink45}>
              {pad.desk === 'connected'
                ? 'No signals from your desk right now.'
                : 'Link your desk to receive signals.'}
            </Text>
          ) : null}
          {signals.map((signal) => (
            <SignalCard
              key={signal.id}
              signal={signal}
              now={now}
              online={pad.desk === 'connected'}
              busy={!!pad.busy}
              signing={!!pad.queue.requests[signal.id]}
              selected={signal.id === params.signal}
              onAnswer={(action) => pad.answer(signal.id, action)}
              onSign={() => pad.sign(signal.id)}
            />
          ))}
        </View>
      </ScrollView>
      {deskOpen ? <DeskSheet onClose={() => setDeskOpen(false)} /> : null}
    </Screen>
  );
}

/** The desk link: the URL of your XOR desk and its pad token. Kept off the main screen; most people set it once. */
function DeskSheet({ onClose }: { onClose: () => void }) {
  const pad = usePad();
  const [urlDraft, setUrlDraft] = useState<string>();
  const url = urlDraft ?? pad.url;
  const [token, setToken] = useState('');
  const [saving, setSaving] = useState(false);
  return (
    <Sheet
      title="Desk link"
      subtitle={pad.url ? `Desk · ${pad.desk}` : 'Connect XORR to your desk'}
      onClose={onClose}
      footer={
        <Button
          label="Save and connect"
          variant="accent"
          loading={saving}
          disabled={!url || !token}
          onPress={async () => {
            setSaving(true);
            try {
              await pad.save({ url, token });
              setToken('');
            } finally {
              setSaving(false);
            }
          }}
        />
      }
    >
      <Field
        label="Desk URL"
        value={url}
        onChangeText={setUrlDraft}
        placeholder="https://your-desk.your-tailnet.ts.net"
      />
      <Field
        label="Pad token"
        value={token}
        onChangeText={setToken}
        placeholder={
          pad.url ? 'Stored securely · enter to replace' : 'From your desk’s pad settings'
        }
        secure
      />
      {pad.error ? (
        <Text variant="secondary" color={colors.down} accessibilityLiveRegion="polite">
          {pad.error}
        </Text>
      ) : null}
      {pad.url ? (
        <Button
          label="Forget desk"
          variant="ghost"
          onPress={async () => {
            await pad.forget();
            setUrlDraft('');
            setToken('');
          }}
        />
      ) : null}
    </Sheet>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  secure,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  secure?: boolean;
}) {
  return (
    <View style={{ gap: space.s8 }}>
      <Text variant="secondary" color={colors.ink55}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        secureTextEntry={secure}
        autoCapitalize="none"
        autoCorrect={false}
        placeholderTextColor={colors.ink38}
        style={[
          typeScale.body,
          border.input,
          {
            color: colors.ink,
            backgroundColor: colors.inputBg,
            borderRadius: radius.tile,
            padding: space.s14,
          },
        ]}
      />
    </View>
  );
}

function detail(value: unknown): string {
  return value === undefined || value === null
    ? 'Not reported'
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value);
}

function SignalCard({
  signal,
  now,
  online,
  busy,
  signing,
  selected,
  onAnswer,
  onSign,
}: {
  signal: Signal;
  now: number;
  online: boolean;
  busy: boolean;
  signing: boolean;
  selected: boolean;
  onAnswer: (action: 'accept' | 'refuse') => Promise<void>;
  onSign: () => Promise<void>;
}) {
  const { proposal } = signal,
    best = proposal.routing?.best;
  const remaining = Math.max(0, Math.ceil((signal.expiresAt - now) / 1000));
  const receipt = isReceipt(signal.receipt) ? signal.receipt : undefined;
  const side = String(proposal.signal.side ?? '').toLowerCase();
  const buy = ['buy', 'long', 'yes'].includes(side);
  return (
    <SheetCard
      padding={0}
      style={{ overflow: 'hidden', borderColor: selected ? colors.accent : colors.cardBorder }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.s10,
          padding: space.s14,
          backgroundColor: buy ? colors.accentBg : colors.neutralBg,
        }}
      >
        <Text variant="cardTitleLg" style={{ flex: 1 }} numberOfLines={1}>
          {side.toUpperCase()}{' '}
          {best?.market ??
            proposal.signal.market ??
            proposal.signal.symbol ??
            'Market not reported'}
        </Text>
        {signal.state === 'awaiting' ? (
          <Text variant="secondarySm" color={colors.ink70}>
            {remaining ? `${remaining}s` : 'Expired'}
          </Text>
        ) : (
          <MiniBadge label={signal.state} />
        )}
      </View>
      <View style={{ padding: space.s14, gap: space.s2 }}>
        <DetailRow label="Size" value={`$${proposal.verdict.sizeUsd}`} />
        <DetailRow label="Venue" value={best?.venue ?? proposal.signal.venue ?? 'Not reported'} />
        <DetailRow label="Quote" value={detail(best?.price)} />
        <DetailRow label="Fees" value={detail(best?.fees)} />
        {proposal.verdict.why.length ? (
          <Text variant="secondarySm" color={colors.ink55} style={{ marginTop: space.s6 }}>
            {proposal.verdict.why.join(' · ')}
          </Text>
        ) : null}
        {signal.state === 'awaiting' ? (
          <View style={{ flexDirection: 'row', gap: space.s10, marginTop: space.s10 }}>
            <Button
              style={{ flex: 1 }}
              label="Refuse"
              variant="secondary"
              disabled={!canAnswer(signal, now) || !online || busy}
              onPress={() => onAnswer('refuse')}
            />
            <Button
              style={{ flex: 1 }}
              label="Accept"
              variant={buy ? 'long' : 'short'}
              disabled={!canAnswer(signal, now) || !online || busy}
              onPress={() => onAnswer('accept')}
            />
          </View>
        ) : null}
        {signing && signal.state === 'accepted' ? (
          <Button
            label="Sign in phone wallet"
            variant="accent"
            disabled={!remaining || !online || busy}
            onPress={onSign}
            style={{ marginTop: space.s10 }}
          />
        ) : null}
        {signal.error ? (
          <Text variant="secondary" color={colors.down}>
            {signal.error}
          </Text>
        ) : null}
        {receipt ? (
          <Button
            label="Open receipt"
            variant="ghost"
            onPress={() => Linking.openURL(receipt.explorer)}
          />
        ) : null}
        <View
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6, marginTop: space.s6 }}
        >
          <Icon name="shield" size={13} color={colors.ink38} />
          <Text variant="footnote" color={colors.ink38}>
            Nothing trades until you sign in your wallet.
          </Text>
        </View>
      </View>
    </SheetCard>
  );
}
