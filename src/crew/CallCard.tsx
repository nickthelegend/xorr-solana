/**
 * A call in a crew room: the side and market as the headline, entry against the live price with the move since, and a
 * Copy that opens the person's own order sheet. Green and red here are the side of the trade and the P&L since entry,
 * both of which are the colour law's own meanings.
 */
import React from 'react';
import { View } from 'react-native';
import {
  Button,
  MiniBadge,
  Price,
  SheetCard,
  Text,
  colors,
  pnlTone,
  price,
  radius,
  space,
} from '@/ui';
import type { CrewCall, CrewMessage } from './api';

const BUYS = ['long', 'buy', 'yes'];

/** The move since entry in the caller's favour: a short that falls is a gain. */
export function callMove(call: CrewCall, now: number | null | undefined): number | null {
  if (call.entryPrice == null || now == null || !call.entryPrice) return null;
  const raw = ((now - call.entryPrice) / call.entryPrice) * 100;
  return (
    (BUYS.includes(call.side) ? raw : -raw) * (call.kind === 'perps' ? (call.leverage ?? 1) : 1)
  );
}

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
  return (
    <SheetCard
      padding={0}
      style={{
        overflow: 'hidden',
        maxWidth: 320,
        alignSelf: mine ? 'flex-end' : 'flex-start',
        width: '86%',
      }}
    >
      <View
        style={{
          paddingHorizontal: space.s14,
          paddingVertical: space.s12,
          backgroundColor: buy ? colors.upBg : colors.downBg,
          gap: space.s2,
        }}
      >
        <Text variant="secondarySm" color={buy ? colors.up : colors.down} figure="market">
          {mine ? 'Your call' : `${message.author.walletShort} called`} · {call.kind}
        </Text>
        <Text variant="titleLg" numberOfLines={1}>
          {call.side.toUpperCase()} {call.market}
          {call.leverage ? ` ${call.leverage}×` : ''}
        </Text>
      </View>
      <View style={{ padding: space.s14, gap: space.s10 }}>
        <View style={{ flexDirection: 'row', gap: space.s10 }}>
          <Stat label="Entry" value={call.entryPrice == null ? '—' : price(call.entryPrice)} />
          <Stat label="Now" value={now == null ? '—' : price(now)} />
          <View style={{ flex: 1, gap: space.s2 }}>
            <Text variant="secondarySm" color={colors.ink45}>
              Since call
            </Text>
            {move == null ? (
              <Text variant="value" color={colors.ink45}>
                —
              </Text>
            ) : (
              <Price variant="value" tone={pnlTone(move)}>
                {`${move >= 0 ? '+' : '−'}${Math.abs(move).toLocaleString('en-US', { maximumFractionDigits: 1 })}%`}
              </Price>
            )}
          </View>
        </View>
        {call.tp != null || call.sl != null || call.sizeUsd != null ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s6 }}>
            {call.sizeUsd != null ? (
              <MiniBadge label={`Size $${call.sizeUsd.toLocaleString('en-US')}`} />
            ) : null}
            {call.tp != null ? <MiniBadge label={`TP ${price(call.tp)}`} /> : null}
            {call.sl != null ? <MiniBadge label={`SL ${price(call.sl)}`} tone="warn" /> : null}
          </View>
        ) : null}
        {call.note || message.text ? (
          <Text variant="body" color={colors.ink70}>
            {call.note ?? message.text}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
          <Text variant="secondarySm" color={colors.ink45} style={{ flex: 1 }}>
            {message.copyCount ? `${message.copyCount} copied` : 'No copies yet'}
          </Text>
          {mine ? (
            <Text variant="control" color={colors.ink45}>
              Your call
            </Text>
          ) : message.copiedByMe ? (
            <View
              style={{
                paddingHorizontal: space.s12,
                height: 34,
                borderRadius: radius.full,
                backgroundColor: colors.surfaceAlt,
                justifyContent: 'center',
              }}
            >
              <Text variant="control" color={colors.ink70}>
                Copied
              </Text>
            </View>
          ) : (
            <Button
              label="Copy"
              variant={buy ? 'long' : 'short'}
              height={38}
              style={{ minWidth: 96 }}
              onPress={onCopy}
            />
          )}
        </View>
      </View>
    </SheetCard>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, gap: space.s2 }}>
      <Text variant="secondarySm" color={colors.ink45}>
        {label}
      </Text>
      <Text variant="value" figure="market" numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}
