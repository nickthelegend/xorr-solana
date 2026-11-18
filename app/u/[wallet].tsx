/**
 * A trader's profile — `/u/<wallet>` (2026-11-13).
 *
 * Who is this caller, and are their calls any good? Their public calls, each with the live move since it was posted in
 * the caller's favour, how many times their calls were copied and by how many people, and the crews they are in. Only
 * what the reader could already see in a room (`GET /traders/:wallet`): public crews and the reader's own.
 *
 * "Up since posted" is today's price against each call's entry, live, never a stored outcome: a call that was right
 * last week and is under water now reads as under water. Opened from a crew's members, a call's caller and the
 * leaderboard. On a desktop window it is the desktop profile page.
 */
import React from 'react';
import { ScrollView, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useDesktop } from '@/desktop/useDesktop';
import { useCachedAsync } from '@/data/cache';
import { crewApi, since, type TraderCall } from '@/crew/api';
import { callMove } from '@/crew/CallCard';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { useCallPrices } from '@/crew/useCallPrices';
import { traderRecord } from '@/crew/traderRecord';
import { WebTrader } from '@/web/crews/WebTrader';
import { Icon } from '@/design/Icon';
import {
  ErrorState,
  Eyebrow,
  HeaderBar,
  LoadingRows,
  MiniBadge,
  Press,
  Price,
  SheetCard,
  Text,
  colors,
  percent,
  pnlTone,
  price,
  radius,
  size,
  space,
  Screen,
  WalletMark,
} from '@/ui';
import { toast } from '@/ui/Toast';

const BUYS = ['long', 'buy', 'yes'];

export default function TraderProfileScreen() {
  const { wallet } = useLocalSearchParams<{ wallet: string }>();
  const desktop = useDesktop();
  return desktop ? <WebTrader wallet={String(wallet ?? '')} /> : <PhoneTrader wallet={String(wallet ?? '')} />;
}

function PhoneTrader({ wallet }: { wallet: string }) {
  const router = useRouter();
  const goBack = useGoBack();
  const profile = useCachedAsync(`trader:${wallet}`, () => crewApi.trader(wallet), [wallet]);
  const nowOf = useCallPrices();
  const p = profile.data;
  const record = p ? traderRecord(p.calls, nowOf) : null;
  const short = p?.walletShort ?? `${wallet.slice(0, 4)}…${wallet.slice(-4)}`;
  return (
    <Screen>
      <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Trader</Text>} />
      {profile.error ? (
        <ErrorState error={profile.error} onRetry={profile.reload} />
      ) : !p ? (
        <LoadingRows count={5} />
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ gap: space.s22, paddingTop: space.s16, paddingBottom: space.s30 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s14 }}>
            <WalletMark address={wallet} size={56} />
            <View style={{ flex: 1, gap: space.s4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
                <Text variant="cardTitleLg" figure="market">
                  {short}
                </Text>
                {p.isMe ? <MiniBadge label="You" /> : null}
              </View>
              <Text variant="secondarySm" color={colors.ink45}>
                {`In crews since ${new Date(p.since).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`}
              </Text>
            </View>
            <Press
              accessibilityRole="button"
              accessibilityLabel="Copy wallet address"
              hitHeight={size.hit}
              hitWidth={size.hit}
              onPress={async () => {
                await Clipboard.setStringAsync(p.wallet);
                toast.success('Address copied', short);
              }}
            >
              <Icon name="copy" size={18} color={colors.ink55} />
            </Press>
          </View>
          <SheetCard padding={space.s16} style={{ flexDirection: 'row', gap: space.s10 }}>
            <Stat value={String(p.stats.calls)} label={p.stats.calls === 1 ? 'call' : 'calls'} />
            <Stat value={String(p.stats.copies)} label={p.stats.copies === 1 ? 'copy' : 'copies'} />
            <Stat value={String(p.stats.copiers)} label={p.stats.copiers === 1 ? 'copier' : 'copiers'} />
            <Stat
              value={record && record.priced ? `${record.up}/${record.priced}` : '—'}
              label="up now"
            />
          </SheetCard>
          {record && record.priced ? (
            <Text variant="secondarySm" color={colors.ink45} style={{ marginTop: -space.s12 }}>
              {`${record.up} of ${record.priced} priced calls are in the caller's favour at today's price${record.median != null ? `; the middle one is ${percent(record.median)}` : ''}. Live, not a stored result.`}
            </Text>
          ) : null}
          <View style={{ gap: space.s8 }}>
            <Eyebrow small>Calls</Eyebrow>
            {p.calls.length === 0 ? (
              <Text variant="secondary" color={colors.ink45}>
                {p.isMe ? 'You have not posted a call in a crew yet.' : 'No calls you can see yet.'}
              </Text>
            ) : (
              p.calls.map((m) => <CallLine key={m.id} m={m} now={nowOf(m.call!)} />)
            )}
          </View>
          <View style={{ gap: space.s8 }}>
            <Eyebrow small>Crews</Eyebrow>
            {p.crews.map((c) => (
              <Press
                key={c.id}
                accessibilityRole="button"
                accessibilityLabel={`Open ${c.name}`}
                onPress={() => router.push(`/crew/${c.id}`)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 58 }}
              >
                <CrewAvatar name={c.name} size={38} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="rowPrimary" numberOfLines={1}>
                    {c.name}
                  </Text>
                  <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
                    {`${c.role === 'owner' ? 'Owner' : c.role === 'caller' ? 'Caller' : 'Member'} · ${c.memberCount} member${c.memberCount === 1 ? '' : 's'}${c.privacy === 'invite' ? ' · invite-only' : ''}`}
                  </Text>
                </View>
                {c.mine ? <MiniBadge label="Joined" /> : null}
              </Press>
            ))}
          </View>
        </ScrollView>
      )}
    </Screen>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, gap: space.s2 }}>
      <Text variant="cardTitleLg" figure="market">
        {value}
      </Text>
      <Text variant="secondarySm" color={colors.ink55}>
        {label}
      </Text>
    </View>
  );
}

function CallLine({ m, now }: { m: TraderCall; now: number | null }) {
  const router = useRouter();
  const call = m.call!;
  const move = callMove(call, now);
  const buy = BUYS.includes(call.side);
  const market = call.kind === 'memes' ? `${call.market.slice(0, 4)}…` : call.market;
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${call.side} ${market}, open the market`}
      onPress={() =>
        router.push({
          pathname: call.kind === 'predict' ? '/predict/[market]' : '/venue-market',
          params:
            call.kind === 'predict'
              ? { market: call.market, venue: call.venue }
              : { kind: call.kind, venue: call.venue, market: call.market },
        } as never)
      }
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s12,
        minHeight: 64,
        borderBottomWidth: 1,
        borderBottomColor: colors.hairline,
      }}
    >
      <View
        style={{
          paddingHorizontal: space.s6,
          paddingVertical: space.s2,
          borderRadius: radius.glyph,
          backgroundColor: buy ? colors.accentBg : colors.neutralBg,
        }}
      >
        <Text variant="tagSm" color={buy ? colors.accent : colors.ink}>
          {call.side}
        </Text>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
        <Text variant="rowPrimary" numberOfLines={1}>
          {`${market}${call.leverage ? ` ${call.leverage}×` : ''}`}
        </Text>
        <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
          {`${m.crew.name} · ${since(m.createdAt)} · entry ${call.entryPrice == null ? '—' : price(call.entryPrice)}${m.copyCount ? ` · ${m.copyCount} cop${m.copyCount === 1 ? 'y' : 'ies'}` : ''}`}
        </Text>
      </View>
      {move == null ? (
        <Text variant="secondarySm" color={colors.ink38}>
          —
        </Text>
      ) : (
        <Price variant="delta" tone={pnlTone(move, 1)}>
          {percent(move)}
        </Price>
      )}
    </Press>
  );
}
