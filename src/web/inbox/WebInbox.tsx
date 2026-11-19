/**
 * The Inbox on the desktop (2026-11-13): the list on the left and the chosen item on the right, the way a mail client
 * reads. A crew call opens with its entry against the live price and the move since, and the way to its market, its
 * room and its caller; a fired alert with what it watches and how often it went off; an agent action with its detail,
 * its amount and its transaction. Arrow keys move through the list. The list is the phone's (`useInbox`).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Platform, ScrollView, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Icon } from '@/design/Icon';
import { callTitle, since } from '@/crew/api';
import { callMove } from '@/crew/CallCard';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { useCallPrices } from '@/crew/useCallPrices';
import { plainAgent } from '@/format/activity';
import { useInbox, type InboxItem, type InboxTab } from '@/inbox/useInbox';
import { AgentMark, colors, price } from '@/ui';
import {
  Badge,
  Btn,
  Hoverable,
  Panel,
  SkeletonRows,
  TabStrip,
  WEmpty,
  WError,
  WText,
  deltaColor,
} from '../kit';
import { marketHref } from '../routes';
import { wcolor, wradius, wspace } from '../theme';

const BUYS = ['long', 'buy', 'yes'];

export function WebInbox() {
  const router = useRouter();
  const [tab, setTab] = useState<InboxTab>('all');
  const { items, counts, errors, loading } = useInbox(tab);
  const [selected, setSelected] = useState<string>();
  const current = items.find((i) => i.key === selected) ?? items[0];

  // Up and down move through the list while nothing is being typed.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (/input|textarea/i.test((e.target as HTMLElement | null)?.tagName ?? '')) return;
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const i = items.findIndex((x) => x.key === current?.key);
      const next = items[Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
      if (next) {
        e.preventDefault();
        setSelected(next.key);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [items, current?.key]);

  return (
    <View style={{ flex: 1, flexDirection: 'row', gap: wspace.x4, padding: wspace.x6, paddingBottom: wspace.x5 }}>
      <Panel
        flush
        style={{ width: 420 }}
        title={
          <TabStrip
            label="Show"
            tabs={[
              { value: 'all', label: 'All' },
              { value: 'calls', label: 'Calls', count: counts.calls },
              { value: 'alerts', label: 'Alerts', count: counts.alerts },
              { value: 'agent', label: 'Agent', count: counts.agent },
            ]}
            value={tab}
            onChange={(t) => {
              setTab(t);
              setSelected(undefined);
            }}
          />
        }
        right={
          <Hoverable
            accessibilityRole="button"
            accessibilityLabel="Notification settings"
            tooltip="Notification settings"
            tooltipSide="left"
            onPress={() => router.push('/notifications')}
            style={{ width: 28, height: 28, borderRadius: 6, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="gear" size={15} color={colors.ink55} />
          </Hoverable>
        }
      >
        {errors.map((e) => (
          <WError key={e.label} compact error={e.error} onRetry={e.retry} label={e.label} />
        ))}
        {loading ? (
          <SkeletonRows count={8} height={58} />
        ) : items.length === 0 ? (
          <WEmpty
            icon={tab === 'calls' ? 'chat' : 'inbox'}
            title={
              tab === 'calls'
                ? 'No calls from your crews yet'
                : tab === 'alerts'
                  ? 'No alert has gone off yet'
                  : tab === 'agent'
                    ? 'Your agent has not needed you'
                    : 'Nothing needs you'
            }
            body={
              tab === 'alerts'
                ? 'Set one with the bell on any stock or perp; it lands here when the price crosses.'
                : 'Calls from your crews, alerts that go off and anything your agent asks land here.'
            }
            action={
              tab === 'alerts'
                ? { label: 'Your alerts', onPress: () => router.push('/alerts') }
                : { label: 'Find a crew', onPress: () => router.push('/crew/leaderboard' as Href) }
            }
          />
        ) : (
          <ScrollView style={{ flex: 1 }}>
            {items.map((it) => (
              <ListRow key={it.key} item={it} on={it.key === current?.key} onPress={() => setSelected(it.key)} />
            ))}
          </ScrollView>
        )}
      </Panel>
      <Panel flush style={{ flex: 1 }}>
        {current ? (
          <Detail item={current} />
        ) : (
          <WEmpty
            icon="inbox"
            title={loading ? 'Reading your inbox' : 'Nothing to open'}
            body={loading ? undefined : 'When a call, an alert or your agent needs you, it opens here in full.'}
          />
        )}
      </Panel>
    </View>
  );
}

function ListRow({ item, on, onPress }: { item: InboxItem; on: boolean; onPress: () => void }) {
  const when = since(new Date(item.at).toISOString());
  const head =
    item.type === 'call'
      ? callTitle(item.call.call!)
      : item.type === 'alert'
        ? item.alert.name
        : item.title;
  const sub =
    item.type === 'call'
      ? `${item.call.crew.name} · ${item.call.author.walletShort}`
      : item.type === 'alert'
        ? item.alert.armed === false
          ? 'Went off · quiet until it clears'
          : 'Went off · watching again'
        : item.detail;
  return (
    <Hoverable
      accessibilityRole="button"
      accessibilityLabel={head}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      hoverStyle={on ? null : { backgroundColor: wcolor.hover }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: wspace.x3,
        minHeight: 60,
        paddingHorizontal: wspace.x4,
        paddingVertical: wspace.x2,
        borderBottomWidth: 1,
        borderBottomColor: colors.hairline,
        backgroundColor: on ? wcolor.selected : 'transparent',
      }}
    >
      {item.type === 'call' ? (
        <CrewAvatar name={item.call.crew.name} size={32} />
      ) : item.type === 'alert' ? (
        <Glyph icon="bell" tone={colors.accent} />
      ) : (
        <AgentMark size={32} />
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
          {item.type === 'call' ? (
            <Badge
              label={item.call.call!.side.toUpperCase()}
              tone={BUYS.includes(item.call.call!.side) ? 'up' : 'down'}
            />
          ) : null}
          <WText role="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
            {item.type === 'call' ? head.replace(/^\S+\s/, '') : head}
          </WText>
        </View>
        <WText role="small" color={colors.ink45} numberOfLines={1}>
          {sub}
        </WText>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <WText role="micro" color={colors.ink45}>
          {when}
        </WText>
        {item.type === 'call' && item.call.copiedByMe ? <Badge label="Copied" tone="live" /> : null}
      </View>
    </Hoverable>
  );
}

function Glyph({ icon, tone }: { icon: 'bell' | 'activity'; tone: string }) {
  return (
    <View
      style={{
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: colors.surfaceAlt,
        borderWidth: 1,
        borderColor: wcolor.border,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={icon} size={15} color={tone} />
    </View>
  );
}

function Detail({ item }: { item: InboxItem }) {
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: wspace.x6, gap: wspace.x5, maxWidth: 720 }}>
      {item.type === 'call' ? (
        <CallDetail item={item} />
      ) : item.type === 'alert' ? (
        <AlertDetail item={item} />
      ) : (
        <AgentDetail item={item} />
      )}
    </ScrollView>
  );
}

function Fact({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <View style={{ flex: 1, minWidth: 120, gap: 2 }}>
      <WText role="label" color={colors.ink40}>
        {label}
      </WText>
      <WText role="numLg" figure="market" color={tone}>
        {value}
      </WText>
    </View>
  );
}

function CallDetail({ item }: { item: Extract<InboxItem, { type: 'call' }> }) {
  const router = useRouter();
  const nowOf = useCallPrices();
  const m = item.call;
  const call = m.call!;
  const now = nowOf(call);
  const move = useMemo(() => callMove(call, now), [call, now]);
  const buy = BUYS.includes(call.side);
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x3 }}>
        <CrewAvatar name={m.crew.name} size={40} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <WText role="small" color={colors.ink50}>{`Call in ${m.crew.name}`}</WText>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
            <Badge label={call.side.toUpperCase()} tone={buy ? 'up' : 'down'} />
            <WText role="title" numberOfLines={1}>
              {`${call.market.length > 20 ? `${call.market.slice(0, 6)}…` : call.market}${call.leverage ? ` ${call.leverage}×` : ''}`}
            </WText>
          </View>
        </View>
        <WText role="small" color={colors.ink45}>
          {new Date(m.createdAt).toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </WText>
      </View>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: wspace.x4,
          padding: wspace.x4,
          borderRadius: wradius.panel,
          borderWidth: 1,
          borderColor: wcolor.border,
          backgroundColor: colors.surfaceAlt,
        }}
      >
        <Fact label="Entry" value={call.entryPrice == null ? '—' : price(call.entryPrice)} />
        <Fact label="Now" value={now == null ? '—' : price(now)} />
        <Fact
          label={call.kind === 'perps' && call.leverage ? `Since call at ${call.leverage}×` : 'Since call'}
          value={
            move == null
              ? '—'
              : `${move >= 0 ? '+' : '−'}${Math.abs(move).toLocaleString('en-US', { maximumFractionDigits: 1 })}%`
          }
          tone={deltaColor(move)}
        />
        {call.tp != null ? <Fact label="Take profit" value={price(call.tp)} /> : null}
        {call.sl != null ? <Fact label="Stop loss" value={price(call.sl)} /> : null}
      </View>
      <WText role="micro" color={colors.ink38}>
        {now == null
          ? call.kind === 'predict'
            ? 'A prediction call is priced on its market page.'
            : 'No live price for this market in the lists the app reads.'
          : 'Now is the live price from the venue lists; the move is in the caller’s favour.'}
      </WText>
      {call.note || m.text ? (
        <View style={{ gap: wspace.x1 }}>
          <WText role="label" color={colors.ink40}>
            Note
          </WText>
          <WText role="body">{call.note ?? m.text}</WText>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x3 }}>
        <WText role="small" color={colors.ink50} style={{ flex: 1 }}>
          {`${m.copyCount} ${m.copyCount === 1 ? 'copy' : 'copies'}${m.copiedByMe ? ', one of them yours' : ''}`}
        </WText>
      </View>
      <View style={{ flexDirection: 'row', gap: wspace.x2, flexWrap: 'wrap' }}>
        <Btn
          variant="primary"
          icon="candles"
          label="Open market"
          onPress={() => router.push(marketHref({ kind: call.kind, market: call.market, venue: call.venue }))}
        />
        <Btn icon="chat" label="Open the room" onPress={() => router.push(`/crew/${m.crew.id}` as Href)} />
        <Btn
          icon="users"
          label={`${m.author.walletShort}'s profile`}
          onPress={() => router.push(`/u/${m.author.wallet}` as Href)}
        />
      </View>
    </>
  );
}

function AlertDetail({ item }: { item: Extract<InboxItem, { type: 'alert' }> }) {
  const router = useRouter();
  const a = item.alert;
  const symbol = a.symbol ?? null;
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x3 }}>
        <Glyph icon="bell" tone={colors.accent} />
        <View style={{ flex: 1 }}>
          <WText role="small" color={colors.ink50}>
            Price alert went off
          </WText>
          <WText role="title">{a.name}</WText>
        </View>
        <Badge label={a.armed === false ? 'Quiet' : 'Watching'} tone={a.armed === false ? 'neutral' : 'live'} />
      </View>
      <WText role="body" color={colors.ink65}>
        {a.detail}
      </WText>
      <View style={{ flexDirection: 'row', gap: wspace.x4 }}>
        <Fact label="Last went off" value={new Date(item.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })} />
        <Fact label="Times" value={String(a.fireCount ?? 1)} />
      </View>
      <WText role="small" color={colors.ink50}>
        {a.armed === false
          ? 'It stays quiet until the price moves back across the level, then watches again.'
          : 'The price moved back, so it is watching for the next crossing.'}
      </WText>
      <View style={{ flexDirection: 'row', gap: wspace.x2 }}>
        {symbol ? (
          <Btn
            variant="primary"
            icon="candles"
            label={`Open ${symbol}`}
            onPress={() =>
              router.push(
                /x$/.test(symbol)
                  ? marketHref({ kind: 'stocks', market: symbol, venue: 'jupiter' })
                  : marketHref({ kind: 'perps', market: `${symbol}-PERP`, venue: 'phoenix' }),
              )
            }
          />
        ) : null}
        <Btn icon="gear" label="Manage alerts" onPress={() => router.push('/alerts')} />
      </View>
    </>
  );
}

function AgentDetail({ item }: { item: Extract<InboxItem, { type: 'agent' }> }) {
  const router = useRouter();
  const e = item.event;
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x3 }}>
        <AgentMark size={40} />
        <View style={{ flex: 1 }}>
          <WText role="small" color={colors.ink50}>{`${plainAgent(e.agent) || 'Your agent'} · ${item.when}`}</WText>
          <WText role="title">{item.title}</WText>
        </View>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: item.dot }} />
      </View>
      <WText role="body" color={colors.ink65}>
        {item.detail}
      </WText>
      {e.amount ? (
        <View style={{ flexDirection: 'row' }}>
          <Fact label="Amount" value={e.amount} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: wspace.x2 }}>
        <Btn variant="primary" label="Open" onPress={() => router.push(item.route as Href)} />
        {e.explorer && /^https?:/.test(e.explorer) ? (
          <Btn icon="external" label="Transaction" onPress={() => void Linking.openURL(e.explorer!)} />
        ) : null}
      </View>
    </>
  );
}
