/**
 * A trader's profile on the desktop (2026-11-13): who they are and their record at a glance, then every call they
 * posted that the reader can see, as a table with the entry, today's price and the move since in the caller's favour,
 * and the crews they are in beside it. The data and its limits are the phone's (`app/u/[wallet].tsx`).
 */
import React from 'react';
import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useCachedAsync } from '@/data/cache';
import { crewApi, type TraderCall } from '@/crew/api';
import { callMove } from '@/crew/callMove';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { useCallPrices } from '@/crew/useCallPrices';
import { traderRecord } from '@/crew/traderRecord';
import { colors, percent, price } from '@/ui';
import { toast } from '@/ui/Toast';
import {
  Badge,
  Btn,
  Hoverable,
  Page,
  PageHead,
  Panel,
  SkeletonRows,
  Table,
  WEmpty,
  WError,
  WText,
  deltaColor,
  type Column,
} from '../kit';
import { marketHref } from '../routes';
import { wcolor, wradius, wspace } from '../theme';

const BUYS = ['long', 'buy', 'yes'];

export function WebTrader({ wallet }: { wallet: string }) {
  const router = useRouter();
  const profile = useCachedAsync(`trader:${wallet}`, () => crewApi.trader(wallet), [wallet]);
  const nowOf = useCallPrices();
  const p = profile.data;
  const record = p ? traderRecord(p.calls, nowOf) : null;
  const short = p?.walletShort ?? `${wallet.slice(0, 4)}…${wallet.slice(-4)}`;
  const back = { label: 'Crews', onPress: () => router.push('/crew/leaderboard' as Href) };

  if (profile.error)
    return (
      <Page maxWidth={1240}>
        <PageHead title={short} back={back} />
        <Panel>
          <WError error={profile.error} onRetry={profile.reload} label="Profile" />
        </Panel>
      </Page>
    );

  const rows = (p?.calls ?? []).map((m) => {
    const now = nowOf(m.call!);
    return { m, now, move: callMove(m.call!, now) };
  });
  type R = (typeof rows)[number];
  const columns: Column<R>[] = [
    {
      key: 'call',
      label: 'Call',
      flex: 1.6,
      render: ({ m }) => {
        const c = m.call!;
        return (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2, minWidth: 0 }}>
            <Badge label={c.side.toUpperCase()} tone={BUYS.includes(c.side) ? 'up' : 'down'} />
            <WText role="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
              {`${c.kind === 'memes' ? `${c.market.slice(0, 4)}…` : c.market}${c.leverage ? ` ${c.leverage}×` : ''}`}
            </WText>
          </View>
        );
      },
    },
    {
      key: 'crew',
      label: 'Crew',
      flex: 1.2,
      render: ({ m }) => (
        <WText role="small" color={colors.ink55} numberOfLines={1}>
          {m.crew.name}
        </WText>
      ),
    },
    {
      key: 'at',
      label: 'Posted',
      width: 110,
      sort: (a, b) => a.m.id - b.m.id,
      render: ({ m }) => (
        <WText role="small" color={colors.ink55} figure="market">
          {new Date(m.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
        </WText>
      ),
    },
    {
      key: 'entry',
      label: 'Entry',
      width: 100,
      align: 'right',
      render: ({ m }) => (
        <WText role="num" figure="market">
          {m.call!.entryPrice == null ? '—' : price(m.call!.entryPrice)}
        </WText>
      ),
    },
    {
      key: 'now',
      label: 'Now',
      width: 100,
      align: 'right',
      render: ({ now }) => (
        <WText role="num" figure="market" color={colors.ink70}>
          {now == null ? '—' : price(now)}
        </WText>
      ),
    },
    {
      key: 'move',
      label: 'Since call',
      width: 96,
      align: 'right',
      sort: (a, b) => (a.move ?? -Infinity) - (b.move ?? -Infinity),
      render: ({ move }) => (
        <WText role="num" figure="market" color={deltaColor(move)}>
          {move == null ? '—' : percent(move)}
        </WText>
      ),
    },
    {
      key: 'copies',
      label: 'Copies',
      width: 70,
      align: 'right',
      sort: (a, b) => a.m.copyCount - b.m.copyCount,
      render: ({ m }) => (
        <WText role="num" figure="market" color={colors.ink70}>
          {m.copyCount}
        </WText>
      ),
    },
  ];

  return (
    <Page maxWidth={1240}>
      <PageHead
        title={short}
        back={back}
        sub={
          p
            ? `${p.isMe ? 'Your profile, as other members see it' : 'Trader'} · in crews since ${new Date(p.since).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
            : undefined
        }
        right={
          p ? (
            <Btn
              size="sm"
              icon="copy"
              label="Copy address"
              onPress={async () => {
                await Clipboard.setStringAsync(p.wallet);
                toast.success('Address copied', short);
              }}
            />
          ) : null
        }
      />
      <View style={{ flexDirection: 'row', gap: wspace.x4 }}>
        {(
          [
            ['Calls', p ? String(p.stats.calls) : null, 'Posted in crews you can see'],
            ['Copies', p ? String(p.stats.copies) : null, p ? `By ${p.stats.copiers} ${p.stats.copiers === 1 ? 'person' : 'people'}` : ''],
            [
              'Up now',
              record ? (record.priced ? `${record.up} of ${record.priced}` : '—') : null,
              'Priced calls in the caller’s favour today',
            ],
            [
              'Middle move',
              record ? (record.median == null ? '—' : percent(record.median)) : null,
              'Since each call, at today’s price',
            ],
          ] as const
        ).map(([label, value, note]) => (
          <View
            key={label}
            style={{
              flex: 1,
              gap: 2,
              padding: wspace.x4,
              borderRadius: wradius.panel,
              borderWidth: 1,
              borderColor: wcolor.border,
              backgroundColor: wcolor.panel,
            }}
          >
            <WText role="label" color={colors.ink40}>
              {label}
            </WText>
            {value == null ? (
              <SkeletonRows count={1} height={30} />
            ) : (
              <WText
                role="price"
                figure="market"
                color={label === 'Middle move' && record?.median != null ? deltaColor(record.median) : undefined}
              >
                {value}
              </WText>
            )}
            <WText role="micro" color={colors.ink45}>
              {note}
            </WText>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: wspace.x4, alignItems: 'flex-start' }}>
        <Panel flush title="Calls" style={{ flex: 1 }}>
          {!p ? (
            <SkeletonRows count={6} />
          ) : (
            <Table
              scroll={false}
              columns={columns}
              rows={rows}
              rowKey={(r) => String(r.m.id)}
              rowLabel={(r) => `${r.m.call!.side} ${r.m.call!.market}, open the market`}
              onRowPress={(r: { m: TraderCall }) =>
                router.push(marketHref({ kind: r.m.call!.kind, market: r.m.call!.market, venue: r.m.call!.venue }))
              }
              initialSort={{ key: 'at', dir: 'desc' }}
              empty={
                <WEmpty
                  icon="target"
                  title={p.isMe ? 'You have not posted a call yet' : 'No calls you can see'}
                  body={
                    p.isMe
                      ? 'Post a call in a crew you own or call for, and it shows here with its live move.'
                      : 'Their calls in invite-only crews you are not in stay there.'
                  }
                />
              }
            />
          )}
          <WText role="micro" color={colors.ink38} style={{ padding: wspace.x4 }}>
            Since call is today’s price against the call’s entry, in the caller’s favour and at a perp’s leverage. It is
            live, not a stored result.
          </WText>
        </Panel>
        <Panel flush title="Crews" style={{ width: 340 }}>
          {!p ? (
            <SkeletonRows count={3} height={44} />
          ) : (
            p.crews.map((c) => (
              <Hoverable
                key={c.id}
                accessibilityRole="link"
                accessibilityLabel={`Open ${c.name}`}
                onPress={() => router.push(`/crew/${c.id}` as Href)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: wspace.x3,
                  height: 54,
                  paddingHorizontal: wspace.x4,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.hairline,
                }}
              >
                <CrewAvatar name={c.name} size={30} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <WText role="bodyStrong" numberOfLines={1}>
                    {c.name}
                  </WText>
                  <WText role="micro" color={colors.ink45} numberOfLines={1}>
                    {`${c.role === 'owner' ? 'Owner' : c.role === 'caller' ? 'Caller' : 'Member'} · ${c.memberCount} member${c.memberCount === 1 ? '' : 's'}`}
                  </WText>
                </View>
                {c.privacy === 'invite' ? <Badge label="Invite" /> : null}
                {c.mine ? <Badge label="Joined" tone="live" /> : null}
              </Hoverable>
            ))
          )}
        </Panel>
      </View>
    </Page>
  );
}
