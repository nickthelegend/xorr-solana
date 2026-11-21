/**
 * A call in a club room (2026-11-21, rebuilt after fomo's trade cards and Clashy's squad cards): who called it, the
 * side as a green or red pill, the market and leverage big, entry / now / since the call (live), the faces of who copied
 * it, and one big Copy button coloured by the side. Copy opens the person's own order sheet at the call's side, size and
 * leverage; a confirmed fill is recorded against the call by the room.
 *
 * A call an agent posted carries the agent's mascot and an Agent badge in place of a wallet mark.
 */
import React from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { logoProps, perpLogoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import { AssetMark, Button, ChangePill, MiniBadge, Text, WalletMark, colors, percent, pnlTone, price, radius, space } from '@/ui';
import { sideWord as sideLabel, since, type CrewMessage } from './api';
import { callMove } from './callMove';

const AGENT_ART = require('../../assets/art/agent-avatar.png');
const BUYS = ['long', 'buy', 'yes'];

export { callMove };

/** The ticker a person reads: SOL for SOL-PERP, the first letters of a memecoin's mint. */
export function callSymbol(call: NonNullable<CrewMessage['call']>): string {
  if (call.kind === 'memes') return `${call.market.slice(0, 4)}…`;
  return call.market.replace(/[-/]PERP$/i, '').replace(/-USD$/i, '');
}

export function CallCard({
  message,
  now,
  mine,
  onCopy,
  authorName,
}: {
  message: CrewMessage;
  now: number | null | undefined;
  mine: boolean;
  onCopy: () => void;
  /** How the room names the caller (their profile name, else the short wallet). */
  authorName?: string;
}) {
  const call = message.call!;
  const buy = BUYS.includes(call.side);
  const move = callMove(call, now);
  const symbol = callSymbol(call);
  const logos = useLogos(call.kind === 'memes' ? [] : [symbol]);
  const mark = call.kind === 'perps' ? perpLogoProps(logos, symbol) : call.kind === 'memes' ? { uri: null } : logoProps(logos, symbol);
  const agent = message.agent ?? null;
  const who = mine ? 'You' : agent ? agent.name : (authorName ?? message.author.walletShort);
  const badge = agent ? 'Agent' : message.author.role === 'owner' ? 'Owner' : message.author.role === 'caller' ? 'Caller' : null;
  const sideWord = sideLabel(call.side);
  const terms = [
    call.sizeUsd != null ? `Size $${call.sizeUsd.toLocaleString('en-US')}` : null,
    call.sl != null ? `Stop ${price(call.sl)}` : null,
    call.tp != null ? `Target ${price(call.tp)}` : null,
  ].filter(Boolean);
  const copiers = message.copiers ?? [];
  const note = call.note ?? (message.text || null);

  return (
    <View
      testID="call-card"
      style={{
        width: '100%',
        maxWidth: 320,
        padding: space.s14,
        borderRadius: radius.card,
        backgroundColor: colors.surfaceAlt,
        gap: space.s12,
      }}
    >
      {/* Who called it, and when. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
        {agent ? (
          <View style={{ width: 24, height: 24, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.control }}>
            <Image source={AGENT_ART} style={{ width: 24, height: 24 }} contentFit="cover" />
          </View>
        ) : (
          <WalletMark address={message.author.wallet} size={24} />
        )}
        <Text variant="pill" numberOfLines={1} style={{ flexShrink: 1 }}>
          {who}
        </Text>
        {badge ? <MiniBadge label={badge} /> : null}
        <View style={{ flex: 1 }}>
          <Text variant="label" align="right">
            {since(message.createdAt)}
          </Text>
        </View>
      </View>

      {/* The call: the side, the market, the leverage. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
        <AssetMark gradient={assetGradient(symbol)} {...mark} size={36} />
        <View style={{ flex: 1, minWidth: 0, gap: space.s4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
            <View style={{ paddingHorizontal: space.s8, paddingVertical: 3, borderRadius: radius.glyph, backgroundColor: buy ? colors.upBg : colors.downBg }}>
              <Text variant="micro" color={buy ? colors.up : colors.down}>
                {sideWord}
              </Text>
            </View>
            <Text variant="tab" numberOfLines={1} style={{ flexShrink: 1 }}>
              {symbol}
            </Text>
            {call.leverage ? (
              <Text variant="pill" color={colors.ink55}>
                {`${call.leverage}×`}
              </Text>
            ) : null}
          </View>
          <Text variant="label" numberOfLines={1}>
            {`${call.kind === 'perps' ? 'Perp' : call.kind === 'stocks' ? 'Stock' : call.kind === 'memes' ? 'Meme' : 'Prediction'} · ${call.venue}`}
          </Text>
        </View>
      </View>

      {/* Entry, now, and the move since the call. */}
      <View style={{ flexDirection: 'row', gap: space.s10 }}>
        <Figure label="Entry" value={call.entryPrice == null ? '—' : price(call.entryPrice)} />
        <Figure label="Now" value={now == null ? '—' : price(now)} />
        <View style={{ flex: 1, gap: space.s4, alignItems: 'flex-start' }}>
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
      {note ? (
        <Text variant="body" numberOfLines={3}>
          {note}
        </Text>
      ) : null}

      {/* Who copied it. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8, minHeight: 22 }}>
        {copiers.length ? (
          <View style={{ flexDirection: 'row' }}>
            {copiers.map((w, i) => (
              <View key={w} style={{ marginLeft: i ? -7 : 0, borderRadius: 12, borderWidth: 2, borderColor: colors.surfaceAlt }}>
                <WalletMark address={w} size={20} />
              </View>
            ))}
          </View>
        ) : null}
        <Text variant="meta" style={{ flex: 1 }}>
          {message.copiedByMe
            ? message.copyCount > 1
              ? `You and ${message.copyCount - 1} copied`
              : 'You copied'
            : message.copyCount
              ? `${message.copyCount} copied`
              : 'No copies yet'}
        </Text>
      </View>

      {mine ? null : message.copiedByMe ? (
        <Button label="You’re in" variant="secondary" height={46} disabled onPress={() => undefined} />
      ) : (
        <Button
          label={`Copy · ${sideWord.charAt(0)}${sideWord.slice(1).toLowerCase()}${call.leverage ? ` ${call.leverage}×` : ''}`}
          variant={buy ? 'buy' : 'sell'}
          height={46}
          onPress={onCopy}
        />
      )}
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
