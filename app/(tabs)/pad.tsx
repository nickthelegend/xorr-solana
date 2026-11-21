/**
 * xorrpad — XORR's hardware. Two ways in: Bluetooth (phone and pad) or XORR Desktop (the pad on USB-C to the desk,
 * this phone linked to the desk). Below them, the trade signals the desk raises, answered here or on the pad.
 *
 * The hero is a true render of the pad's CAD (xorrpad repo, tools/render3d), blue only. Every status comes from the
 * real link; a phone without Bluetooth says so on the Bluetooth screen rather than pretending to search.
 */
import React, { useEffect, useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { usePad } from '@/pad/usePad';
import { canAnswer, isReceipt, type Signal } from '@/pad/signals';
import { BluetoothGlyph, DesktopGlyph } from '@/pad/PadGlyphs';
import { Icon } from '@/design/Icon';
import {
  BackButton,
  Button,
  DetailRow,
  MiniBadge,
  Press,
  Screen,
  SheetCard,
  Text,
  colors,
  radius,
  space,
} from '@/ui';

const HERO = require('../../assets/pad/xorrpad-hero.png');

export default function Pad() {
  const pad = usePad();
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now());
  const params = useLocalSearchParams<{ signal?: string }>();
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const signals = Object.values(pad.queue.signals).sort((a, b) =>
    a.id === params.signal ? -1 : b.id === params.signal ? 1 : b.expiresAt - a.expiresAt,
  );
  const link = pad.link.state;
  const deskLinked = pad.desk === 'connected';
  const padBusy = link === 'connecting' || link === 'pairing';
  const status =
    link === 'connected'
      ? 'Pad connected'
      : deskLinked
        ? 'Desk linked'
        : padBusy
          ? 'Pairing…'
          : pad.url && pad.desk === 'connecting'
            ? 'Linking…'
            : 'Not connected';
  const dot =
    link === 'connected' || deskLinked
      ? colors.accent
      : padBusy || pad.desk === 'connecting'
        ? colors.warn
        : colors.ink38;

  const bluetooth =
    link === 'connected'
      ? (pad.link.device ?? 'Connected')
      : link === 'pairing'
        ? 'Pairing…'
        : link === 'connecting'
          ? 'Connecting…'
          : pad.radio === 'unavailable'
            ? 'Not on this device'
            : 'Not paired';
  const desktop = deskLinked
    ? (pad.deskInfo?.host ?? 'Linked')
    : pad.url
      ? pad.desk === 'connecting'
        ? 'Linking…'
        : 'Not reachable'
      : 'Not linked';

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
            {status}
          </Text>
        </View>
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s18, paddingTop: space.s6, paddingBottom: space.s30 }}
      >
        <Image
          source={HERO}
          accessibilityLabel="xorrpad, rendered from its CAD"
          style={{ width: '100%', aspectRatio: 4 / 3, marginTop: -space.s20, marginBottom: -space.s20 }}
          contentFit="contain"
        />

        <View style={{ flexDirection: 'row', gap: space.s10 }}>
          <LinkChoice
            title="Bluetooth"
            value={bluetooth}
            live={link === 'connected'}
            glyph={<BluetoothGlyph size={20} />}
            href="/pad/bluetooth"
            testID="pad-bluetooth"
          />
          <LinkChoice
            title="Desktop"
            value={desktop}
            live={deskLinked}
            glyph={<DesktopGlyph size={20} />}
            href="/pad/desktop"
            testID="pad-desktop"
          />
        </View>

        <View style={{ gap: space.s10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text variant="cardTitle" style={{ flex: 1 }}>
              Signals
            </Text>
            {signals.length ? <MiniBadge label={String(signals.length)} /> : null}
          </View>
          {!signals.length ? (
            <Text variant="secondary" color={colors.ink45}>
              {deskLinked ? 'No signals from your desk right now.' : 'Link your desk to receive signals.'}
            </Text>
          ) : null}
          {pad.error ? (
            <Text variant="secondary" color={colors.down} accessibilityLiveRegion="polite">
              {pad.error}
            </Text>
          ) : null}
          {signals.map((signal) => (
            <SignalCard
              key={signal.id}
              signal={signal}
              now={now}
              online={deskLinked}
              busy={!!pad.busy}
              signing={!!pad.queue.requests[signal.id]}
              selected={signal.id === params.signal}
              onAnswer={(action) => pad.answer(signal.id, action)}
              onSign={() => pad.sign(signal.id)}
            />
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}

/** One of the two ways to connect: a tile with its glyph, its name and the link's real state. */
function LinkChoice({
  title,
  value,
  live,
  glyph,
  href,
  testID,
}: {
  title: string;
  value: string;
  live: boolean;
  glyph: React.ReactNode;
  href: Href;
  testID: string;
}) {
  const router = useRouter();
  return (
    <Press
      testID={testID}
      onPress={() => router.push(href)}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${value}`}
      style={{
        flex: 1,
        minHeight: 132,
        padding: space.s16,
        borderRadius: radius.card,
        backgroundColor: colors.surfaceAlt,
        justifyContent: 'space-between',
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
            backgroundColor: colors.control,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {glyph}
        </View>
        <Icon name="chevron" size={14} color={colors.ink38} />
      </View>
      <View style={{ gap: space.s4 }}>
        <Text variant="cardTitle">{title}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
          {live ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent }} /> : null}
          <Text variant="secondarySm" color={live ? colors.ink70 : colors.ink45} numberOfLines={1} style={{ flexShrink: 1 }}>
            {value}
          </Text>
        </View>
      </View>
    </Press>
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
              variant={buy ? 'buy' : 'sell'}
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
