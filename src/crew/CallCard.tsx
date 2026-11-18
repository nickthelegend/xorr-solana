/**
 * A call in a crew room (LAYOUT-BLUEPRINT §10), after pump.fun's embedded position card and GMGN's inline holding: a
 * filled card, never outlined, that says who called what, where it was entered, where it is now and how far it has
 * moved, at what size and stop, and how many copied it, with Copy one tap away. About 176 tall, at most 300 wide.
 */
import React from 'react';
import { View } from 'react-native';
import { Button, ChangePill, MiniBadge, Text, WalletMark, colors, percent, pnlTone, price, radius, space } from '@/ui';
import { since, type CrewMessage } from './api';
import { callMove } from './callMove';

const BUYS = ['long', 'buy', 'yes'];

export { callMove };

export function CallCard({
  message,
  now,
  mine,
  onCopy,
}: {
  message: CrewMessage;
  now: number | null | undefined;
  mine: boolean;
  onCopy: () => void;
}) {
  const call = message.call!;
  const buy = BUYS.includes(call.side);
  const move = callMove(call, now);
  const market = call.kind === 'memes' ? `${call.market.slice(0, 4)}…` : call.market;
  const terms = [
    call.sizeUsd != null ? `Size $${call.sizeUsd.toLocaleString('en-US')}` : null,
    call.sl != null ? `Stop ${price(call.sl)}` : null,
    call.tp != null ? `Target ${price(call.tp)}` : null,
  ].filter(Boolean);
  return (
    <View
      testID="call-card"
      style={{
        width: '100%',
        maxWidth: 300,
        alignSelf: mine ? 'flex-end' : 'flex-start',
        padding: space.s14,
        borderRadius: radius.tile,
        backgroundColor: colors.surfaceAlt,
        gap: space.s10,
      }}
    >
      {/* Head: who, their role, what kind, how long ago. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
        <WalletMark address={message.author.wallet} size={20} />
        <Text variant="pill" numberOfLines={1} style={{ flexShrink: 1 }} figure="market">
          {mine ? 'You' : message.author.walletShort}
        </Text>
        {message.author.role === 'owner' || message.author.role === 'caller' ? <MiniBadge label="Caller" /> : null}
        <View style={{ flex: 1 }}>
          <Text variant="label" align="right">{`${call.kind} · ${since(message.createdAt)}`}</Text>
        </View>
      </View>
      {/* The call: the side as a badge, then the market and leverage. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
        <View
          style={{
            paddingHorizontal: space.s8,
            paddingVertical: space.s2,
            borderRadius: radius.glyph,
            backgroundColor: buy ? colors.accentBg : colors.control,
          }}
        >
          <Text variant="micro" color={buy ? colors.accent : colors.ink}>
            {call.side}
          </Text>
        </View>
        <Text variant="title" numberOfLines={1} style={{ flexShrink: 1 }}>
          {`${market}${call.leverage ? ` ${call.leverage}×` : ''}`}
        </Text>
      </View>
      {/* Figures: entry, now, and the move since the call as a pill. */}
      <View style={{ flexDirection: 'row', gap: space.s10 }}>
        <Figure label="Entry" value={call.entryPrice == null ? '—' : price(call.entryPrice)} />
        <Figure label="Now" value={now == null ? '—' : price(now)} />
        <View style={{ flex: 1, gap: space.s4 }}>
          <Text variant="label">Since call</Text>
          {move == null ? (
            <Text variant="rowValue" color={colors.ink55}>
              {'—'}
            </Text>
          ) : (
            <ChangePill label={percent(move)} tone={pnlTone(move, 1)} />
          )}
        </View>
      </View>
      {terms.length ? <Text variant="meta">{terms.join(' · ')}</Text> : null}
      {call.note || message.text ? (
        <Text variant="body" numberOfLines={3}>
          {call.note ?? message.text}
        </Text>
      ) : null}
      {/* Footer: how many copied, and Copy. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10, minHeight: 36 }}>
        <Text variant="meta" style={{ flex: 1 }}>
          {message.copiedByMe ? 'You’re in' : message.copyCount ? `${message.copyCount} copied` : 'No copies yet'}
        </Text>
        {mine || message.copiedByMe ? null : (
          <Button label="Copy" variant="accent" height={32} style={{ minWidth: 80, paddingHorizontal: space.s16 }} onPress={onCopy} />
        )}
      </View>
    </View>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, gap: space.s4 }}>
      <Text variant="label">{label}</Text>
      <Text variant="rowValue" figure="market" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}
