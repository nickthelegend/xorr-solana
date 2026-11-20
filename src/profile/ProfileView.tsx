/**
 * One profile screen for you and for everyone else (2026-11-19, after Clashy v2's You and Player pages, in XORR's own
 * look): who they are, what their record says, and what they hold, call and list.
 *
 *   identity    the wallet's mark, the name and @handle they chose (else the short wallet), the bio, and badges from
 *               real activity only (a day streak, a caller role);
 *   value       yours only: your recorded value and its chart over a range (`/portfolio/history`). Nobody else's
 *               money is recorded by the server, so another person's page has no net worth rather than a guess;
 *   stats       trades (yours), calls, copies, how many calls are up now at today's price, and the day streak;
 *   tabs        Agents (the agents they run, with each one's record: `/agents` for you, `/people/:wallet/agents` for
 *               anyone else; 2026-11-20, Nick: "our profile page should show which agents are there"), Positions (open
 *               perps read by wallet from each venue, plus your xStock holdings), Calls (their crew calls you can see),
 *               Strategies (Strategy Market listings by that wallet), Crews.
 *
 * Every figure is read, not made: a source that does not answer says so in its place.
 */
import React, { useMemo, useState } from 'react';
import { Image, Share, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { Icon } from '@/design/Icon';
import { assetGradient } from '@/design/gradients';
import { api } from '@/data/api';
import { ApiError } from '@/data/apiError';
import { useAsync } from '@/data/useAsync';
import { useCachedAsync } from '@/data/cache';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useLogos, perpLogoProps } from '@/data/useLogos';
import { me as meApi } from '@/data/me';
import { repos } from '@/data';
import { system } from '@/data/system';
import { shellApi } from '@/shell/api';
import { crewApi, since, type TraderCall } from '@/crew/api';
import { callMove } from '@/crew/CallCard';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { useCallPrices } from '@/crew/useCallPrices';
import { traderRecord } from '@/crew/traderRecord';
import { strategyMarket } from '@/strategyMarket/api';
import { MarketRow } from '@/strategyMarket/parts';
import { venueName } from '@/trade/model';
import {
  AreaChart,
  AssetMark,
  LoadingRows,
  MiniBadge,
  NoticeRow,
  Panel,
  Placeholder,
  Press,
  Price,
  SplitFigure,
  StatPanel,
  Text,
  TextTabs,
  TimeChips,
  WalletMark,
  colors,
  money,
  percent,
  pnlTone,
  price,
  radius,
  size,
  space,
} from '@/ui';
import { toast } from '@/ui/Toast';
import { avatarFor } from './avatars';
import { profileApi, type Profile } from './api';
import type { Agent } from '@/data/types';
import { dayStreak } from './streak';
import { ListRise } from '@/ui/ListRise';
import { PopIn } from '@/ui/PopIn';
import { Rise } from '@/ui/Rise';
import { TabFade } from '@/ui/TabFade';
import { FollowButtons } from '@/social/FollowButtons';

const BANNER_ART = require('../../assets/art/scenes/profile-banner.png');
const EMPTY_TAB_ART = require('../../assets/art/scenes/empty-positions.png');
const STREAK_ART = require('../../assets/art/scenes/streak.png');
const AGENT_ART = require('../../assets/art/agent-avatar.png');

type Range = '1D' | '1W' | '1M' | 'ALL';
type Tab = 'agents' | 'positions' | 'calls' | 'strategies' | 'crews';
const BUYS = ['long', 'buy', 'yes'];
const signed = (v: number) => `${v > 0 ? '+' : ''}${money(v)}`;
const notFound = (e: unknown) => e instanceof ApiError && e.status === 404;

/** A read that may answer 404 for "nothing here", which is an answer rather than a failure. */
async function orNull<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    if (notFound(e)) return null;
    throw e;
  }
}

export function ProfileView({
  wallet,
  isMe,
  fallbackName,
  footer,
}: {
  wallet: string;
  isMe: boolean;
  /** What to call your own account before you pick a name (your email or Basename). */
  fallbackName?: string | null;
  /** Your own page's extras under the tabs (account switcher, links). */
  footer?: React.ReactNode;
}) {
  const router = useRouter();
  const profile = useAsync(() => (isMe ? profileApi.me() : orNull(profileApi.of(wallet))), [wallet, isMe]);
  const trader = useCachedAsync(`trader:${wallet}`, () => orNull(crewApi.trader(wallet)), [wallet]);
  const fills = useAsync(() => (isMe ? meApi.fills() : Promise.resolve(null)), [wallet, isMe]);
  useFreshOnReturn(profile, trader, fills);
  const nowOf = useCallPrices();
  const [tab, setTab] = useState<Tab>('agents');
  const agents = useCachedAsync(`profile:agents:${isMe ? 'me' : wallet}`, () => agentsOf(wallet, isMe), [wallet, isMe]);
  useFreshOnReturn(agents);

  const p: Profile | null = profile.data ?? null;
  const t = trader.data ?? null;
  const short = `${wallet.slice(0, 4)}…${wallet.slice(-4)}`;
  const name = p?.displayName ?? (p?.handle ? `@${p.handle}` : null) ?? (isMe ? fallbackName : null) ?? short;
  const record = t ? traderRecord(t.calls, nowOf) : null;
  const streak = useMemo(
    () =>
      dayStreak([
        ...(t?.calls.map((m) => m.createdAt) ?? []),
        ...(fills.data?.fills.map((f) => f.landedAt) ?? []),
      ]),
    [t, fills.data],
  );
  const caller = t?.crews.some((c) => c.role === 'caller' || c.role === 'owner') ?? false;
  const nothing = !isMe && profile.data === null && trader.data === null && !profile.loading && !trader.loading;

  async function share() {
    try {
      await Share.share({ message: `${name}${p?.handle && name !== `@${p.handle}` ? ` (@${p.handle})` : ''} on XORR · ${wallet}` });
    } catch (e) {
      toast.error('Couldn’t open sharing', e instanceof Error ? e.message : undefined);
    }
  }

  if (nothing) {
    return (
      <NoticeRow text="Nobody you can see trades from this wallet yet" style={{ marginTop: space.s16 }} />
    );
  }

  return (
    <View style={{ gap: space.s20 }}>
      {/* Identity: the mark with the actions beside it, the name, the handle and wallet, the bio, the badges. */}
      <Rise index={0} style={{ gap: space.s12 }}>
        {/*
          Clashy's profile header (2026-11-19): a banner of XORR's glass objects on a shelf with the agent at its end, the
          avatar row pulled up over its lower edge.
        */}
        <View style={{ height: 132, borderRadius: radius.panelLg, backgroundColor: colors.surfaceAlt, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
          <Image source={BANNER_ART} style={{ width: '92%', height: 120 }} resizeMode="contain" accessibilityIgnoresInvertColors />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: -46, paddingLeft: space.s12 }}>
          {/* The avatar they picked (onboarding or Edit profile), else the wallet's own mark. */}
          {/* It settles in once, a beat after the banner; a new pick re-keys it. */}
          <PopIn key={p?.avatar ?? wallet} index={1}>
            {avatarFor(p?.avatar) ? (
              <Image source={avatarFor(p?.avatar)!} style={{ width: 84, height: 84, borderRadius: 42, borderWidth: 4, borderColor: colors.bg }} accessibilityLabel="Avatar" />
            ) : (
              <View style={{ borderRadius: 46, borderWidth: 4, borderColor: colors.bg }}>
                <WalletMark address={wallet} size={76} />
              </View>
            )}
          </PopIn>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
            {isMe ? (
              <Press
                accessibilityRole="button"
                accessibilityLabel="Edit profile"
                onPress={() => router.push('/edit-profile')}
                style={{ height: 40, paddingHorizontal: space.s16, borderRadius: radius.full, backgroundColor: colors.ink, justifyContent: 'center' }}
              >
                <Text variant="pill" color={colors.bg}>
                  Edit profile
                </Text>
              </Press>
            ) : (
              // Follow / Requested / Following and Message (src/social/FollowButtons.tsx, 2026-11-19).
              <FollowButtons wallet={wallet} />
            )}
            <RoundIcon icon="send" label="Share profile" onPress={() => void share()} />
          </View>
        </View>
        <View style={{ gap: space.s4 }}>
          {profile.loading && !p ? (
            <Placeholder width={180} height={28} />
          ) : (
            <Text variant="title" numberOfLines={1}>
              {name}
            </Text>
          )}
          <Press
            accessibilityRole="button"
            accessibilityLabel={`Copy wallet address ${wallet}`}
            hitHeight={size.hit}
            onPress={async () => {
              await Clipboard.setStringAsync(wallet);
              toast.success('Address copied', short);
            }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6, alignSelf: 'flex-start' }}
          >
            <Text variant="meta">
              {name === short ? 'Copy address' : [p?.handle && name !== `@${p.handle}` ? `@${p.handle}` : null, short].filter(Boolean).join(' · ')}
            </Text>
            <Icon name="copy" size={13} color={colors.ink55} />
          </Press>
          {p?.bio ? (
            <Text variant="body" color={colors.ink70}>
              {p.bio}
            </Text>
          ) : null}
        </View>
        {streak > 0 || caller || (!isMe && t?.isMe) || (agents.data?.length ?? 0) > 0 ? (
          // Badges are earned: each settles in once.
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s6 }}>
            {streak > 0 ? (
              <PopIn index={2}>
                <MiniBadge label={`${streak}-day streak`} />
              </PopIn>
            ) : null}
            {caller ? (
              <PopIn index={3}>
                <MiniBadge label="Caller" />
              </PopIn>
            ) : null}
            {!isMe && t?.isMe ? <MiniBadge label="You" /> : null}
            {agents.data?.length ? (
              <PopIn index={4}>
                <MiniBadge label={`Runs ${agents.data.length} agent${agents.data.length === 1 ? '' : 's'}`} />
              </PopIn>
            ) : null}
          </View>
        ) : null}
      </Rise>

      {isMe ? (
        <Rise index={1}>
          <OwnValue />
        </Rise>
      ) : null}

      {/*
        The record: only figures a source gave, rolling in. A label and a figure each (2026-11-20), no caption: the label
        says what the figure is ("Calls up" only when calls are priced, else "Calls").
      */}
      <Rise index={2} style={{ flexDirection: 'row', gap: space.s8 }}>
        {isMe ? (
          <StatPanel label="Trades" value={fills.data ? String(fills.data.fills.length) : fills.error ? '—' : '·'} rolling />
        ) : (
          <StatPanel label="Copies" value={t ? String(t.stats.copies) : '—'} caption={t ? `${t.stats.copiers} copier${t.stats.copiers === 1 ? '' : 's'}` : undefined} rolling />
        )}
        <StatPanel
          rolling
          label={record && record.priced ? 'Calls up' : 'Calls'}
          value={record && record.priced ? `${record.up}/${record.priced}` : t ? String(t.stats.calls) : '—'}
          tone={record && record.priced ? (record.up * 2 >= record.priced ? 'up' : 'down') : 'ink'}
        />
        <StatPanel label="Streak" value={`${streak} ${streak === 1 ? 'day' : 'days'}`} art={STREAK_ART} rolling />
      </Rise>
      {trader.error ? <NoticeRow text="Their calls didn’t load" onAction={trader.reload} /> : null}

      <View>
        <Rise index={3}>
          <TextTabs
            options={[
              { value: 'agents', label: agents.data ? `Agents ${agents.data.length}` : 'Agents' },
              { value: 'positions', label: 'Positions' },
              { value: 'calls', label: t ? `Calls ${t.stats.calls}` : 'Calls' },
              { value: 'strategies', label: 'Strategies' },
              { value: 'crews', label: t ? `Crews ${t.crews.length}` : 'Crews' },
            ]}
            value={tab}
            onChange={setTab}
          />
        </Rise>
        <TabFade tab={tab} style={{ marginTop: space.s8 }}>
          {tab === 'agents' ? (
            <AgentList read={agents} isMe={isMe} />
          ) : tab === 'positions' ? (
            <Positions wallet={wallet} isMe={isMe} />
          ) : tab === 'calls' ? (
            !t ? (
              trader.loading ? <LoadingRows count={3} /> : <Empty text={isMe ? 'No calls yet' : 'No calls you can see'} />
            ) : t.calls.length ? (
              t.calls.map((m, i) => (
                <ListRise key={m.id} index={i} from={3}>
                  <CallLine m={m} now={nowOf(m.call!)} />
                </ListRise>
              ))
            ) : (
              <Empty text={isMe ? 'No calls yet' : 'No calls you can see'} />
            )
          ) : tab === 'strategies' ? (
            <Strategies wallet={wallet} isMe={isMe} />
          ) : !t || !t.crews.length ? (
            trader.loading ? <LoadingRows count={2} /> : <Empty text={isMe ? 'No crews yet' : 'No crews you can see'} />
          ) : (
            t.crews.map((c, i) => (
              <ListRise key={c.id} index={i} from={3}>
                <Press
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${c.name}`}
                  onPress={() => router.push(`/crew/${c.id}`)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 58 }}
                >
                  <CrewAvatar name={c.name} size={38} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text variant="rowTitle" numberOfLines={1}>
                      {c.name}
                    </Text>
                    <Text variant="meta" numberOfLines={1}>
                      {`${c.role === 'owner' ? 'Owner' : c.role === 'caller' ? 'Caller' : 'Member'} · ${c.memberCount} member${c.memberCount === 1 ? '' : 's'}${c.privacy === 'invite' ? ' · invite-only' : ''}`}
                    </Text>
                  </View>
                  {c.mine && !isMe ? <MiniBadge label="Joined" /> : null}
                </Press>
              </ListRise>
            ))
          )}
        </TabFade>
      </View>

      {footer}
    </View>
  );
}

/** Your recorded value and its line over a range, as Portfolio draws it. Yours only: nobody else's is recorded. */
function OwnValue() {
  const [range, setRange] = useState<Range>('1M');
  const history = useAsync(() => system.portfolioHistory(range), [range]);
  const points = (history.data?.points ?? []).filter((x) => Number.isFinite(x.totalUsd));
  const first = points[0]?.totalUsd;
  const last = points.at(-1)?.totalUsd;
  const change = first != null && last != null && points.length >= 2 ? last - first : null;
  return (
    <Panel plain>
      <Text variant="meta">Net worth</Text>
      <SplitFigure variant="displayM">{last == null ? '—' : money(last)}</SplitFigure>
      {change != null ? (
        <Price variant="pill" tone={pnlTone(change)} figure="own">
          {`${signed(change)}${first ? ` (${percent((change / first) * 100)})` : ''} · ${range === 'ALL' ? 'all time' : range === '1D' ? 'today' : range === '1W' ? 'this week' : 'this month'}`}
        </Price>
      ) : null}
      <View style={{ marginTop: space.s12 }}>
        {history.error ? (
          <NoticeRow text="Value history didn’t load" onAction={history.reload} />
        ) : history.loading ? (
          <Placeholder height={150} />
        ) : points.length >= 2 && points.some((x) => x.totalUsd > 0) ? (
          <AreaChart
            data={points.map((x) => x.totalUsd)}
            times={points.map((x) => x.at)}
            height={150}
            color={change != null && change < 0 ? colors.down : colors.up}
            formatValue={(v) => money(v)}
            drawIn
          />
        ) : (
          <Text variant="meta" style={{ paddingVertical: space.s20 }} align="center">
            No value recorded yet
          </Text>
        )}
      </View>
      <TimeChips
        options={[
          { value: '1D', label: '1D' },
          { value: '1W', label: '1W' },
          { value: '1M', label: '1M' },
          { value: 'ALL', label: 'All' },
        ]}
        value={range}
        onChange={setRange}
      />
    </Panel>
  );
}

type OpenPerp = { venue: string; market: string; side: string; pnl: number | null };

/** Open perps for any wallet (each venue's positions are public on Solana), and your own xStock holdings. */
function Positions({ wallet, isMe }: { wallet: string; isMe: boolean }) {
  const router = useRouter();
  const perps = useAsync(async () => {
    const venues = (await shellApi.perpVenues()).venues.map((v) => v.id);
    const read = await Promise.all(
      venues.map(async (venue) => {
        try {
          const r = await api.get<{ positions: { market: string; side: string; unrealizedPnlUsd: number | null }[] }>(
            `/perps/${venue}/positions?owner=${encodeURIComponent(wallet)}`,
          );
          return { venue, rows: r.positions.map((x) => ({ venue, market: x.market, side: x.side, pnl: x.unrealizedPnlUsd })), failed: false };
        } catch {
          return { venue, rows: [] as OpenPerp[], failed: true };
        }
      }),
    );
    return { rows: read.flatMap((v) => v.rows), failed: read.filter((v) => v.failed).map((v) => v.venue) };
  }, [wallet]);
  const holdings = useAsync(() => (isMe ? repos.portfolio.balance() : Promise.resolve(null)), [wallet, isMe]);
  const stocks = (holdings.data?.holdings ?? []).filter((h) => !['USDC', 'SOL'].includes(h.symbol) && h.units > 0);
  const bases = useMemo(
    () => [...(perps.data?.rows ?? []).map((r) => r.market.replace(/[-/].*$/, '')), ...stocks.map((h) => h.symbol)],
    [perps.data, stocks],
  );
  const logos = useLogos(bases);
  if (perps.loading || holdings.loading) return <LoadingRows count={3} />;
  const rows = perps.data?.rows ?? [];
  return (
    <View>
      {rows.map((r) => {
        const base = r.market.replace(/[-/].*$/, '');
        const buy = BUYS.includes(r.side.toLowerCase());
        return (
          <Press
            key={`${r.venue}:${r.market}:${r.side}`}
            accessibilityRole="button"
            accessibilityLabel={`${r.side} ${r.market} on ${venueName(r.venue)}`}
            onPress={() => router.push({ pathname: '/venue-market', params: { kind: 'perps', venue: r.venue, market: r.market } })}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 60 }}
          >
            <AssetMark gradient={assetGradient(base)} {...perpLogoProps(logos, base)} size={size.listMark} />
            <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
                <Text variant="rowTitle" numberOfLines={1}>
                  {base}
                </Text>
                <Text variant="pill" color={buy ? colors.up : colors.down}>
                  {r.side.toUpperCase()}
                </Text>
              </View>
              <Text variant="meta">{`Perp · ${venueName(r.venue)}`}</Text>
            </View>
            {r.pnl == null ? (
              <Text variant="meta">—</Text>
            ) : (
              <Price variant="rowValue" tone={pnlTone(r.pnl, 0.005)} figure="own">
                {signed(r.pnl)}
              </Price>
            )}
          </Press>
        );
      })}
      {stocks.map((h) => (
        <Press
          key={h.symbol}
          accessibilityRole="button"
          accessibilityLabel={`${h.symbol} holding`}
          onPress={() => router.push({ pathname: '/venue-market', params: { kind: 'stocks', venue: 'jupiter', market: h.symbol } })}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 60 }}
        >
          <AssetMark gradient={assetGradient(h.symbol)} uri={logos[h.symbol] ?? null} size={size.listMark} />
          <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
            <Text variant="rowTitle" numberOfLines={1}>
              {h.symbol}
            </Text>
            <Text variant="meta">Stock token</Text>
          </View>
          <Price variant="rowValue" figure="own">
            {h.usd == null ? '—' : money(h.usd)}
          </Price>
        </Press>
      ))}
      {!rows.length && !stocks.length ? (
        <Empty text={isMe ? 'Nothing open right now' : 'No open perps'} />
      ) : null}
      {perps.data?.failed.length ? (
        <Text variant="meta" color={colors.ink40} style={{ marginTop: space.s8 }}>
          {`${perps.data.failed.map(venueName).join(', ')} didn’t answer`}
        </Text>
      ) : null}
      {perps.error ? <NoticeRow text="Positions didn’t load" onAction={perps.reload} /> : null}
    </View>
  );
}

/** The Strategy Market listings this wallet wrote. */
function Strategies({ wallet, isMe }: { wallet: string; isMe: boolean }) {
  const router = useRouter();
  const listed = useCachedAsync('market:strategies:all', () => strategyMarket.list(), []);
  const mine = (listed.data?.strategies ?? []).filter((s) => s.author.wallet === wallet);
  const logos = useLogos(useMemo(() => mine.map((s) => s.instrument.label.replace(/[-/].*$/, '')), [mine]));
  if (listed.loading && !listed.data) return <LoadingRows count={2} />;
  if (listed.error && !listed.data) return <NoticeRow text="Strategies didn’t load" onAction={listed.reload} />;
  if (!mine.length) return <Empty text="No strategies listed" />;
  return (
    <View>
      {mine.map((s, i) => (
        <MarketRow key={s.id} s={s} logos={logos} last={i === mine.length - 1} onPress={() => router.push({ pathname: '/market/[id]', params: { id: s.id } })} />
      ))}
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
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 60 }}
    >
      <View style={{ paddingHorizontal: space.s8, height: 24, borderRadius: radius.full, justifyContent: 'center', backgroundColor: colors.control }}>
        <Text variant="pill" color={buy ? colors.up : colors.down}>
          {call.side.toUpperCase()}
        </Text>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
        <Text variant="rowTitle" numberOfLines={1}>
          {`${market}${call.leverage ? ` ${call.leverage}×` : ''}`}
        </Text>
        <Text variant="meta" numberOfLines={1}>
          {`${m.crew.name} · ${since(m.createdAt)} · entry ${call.entryPrice == null ? '—' : price(call.entryPrice)}${m.copyCount ? ` · ${m.copyCount} cop${m.copyCount === 1 ? 'y' : 'ies'}` : ''}`}
        </Text>
      </View>
      {move == null ? (
        <Text variant="meta">—</Text>
      ) : (
        <Price variant="rowValue" tone={pnlTone(move, 1)}>
          {percent(move)}
        </Price>
      )}
    </Press>
  );
}

function RoundIcon({ icon, label, onPress }: { icon: 'send' | 'copy'; label: string; onPress: () => void }) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      hitHeight={size.hit}
      hitWidth={size.hit}
      onPress={onPress}
      style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.control, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon name={icon} size={17} color={colors.ink} />
    </Press>
  );
}

/** The agents a wallet runs: yours from the roster (hired ones), anyone else's from their public list. */
async function agentsOf(wallet: string, isMe: boolean): Promise<Agent[]> {
  if (isMe) return (await repos.bot.listAgents()).filter((a) => a.hired);
  return (await api.get<{ agents: Agent[] }>(`/people/${encodeURIComponent(wallet)}/agents`)).agents;
}

/**
 * The Agents tab: each agent as the XORR mascot on a lavender tile, its name and what it does, and its 30-day P&L over
 * its trade count. Yours open the agent; another person's are their record, read-only.
 */
function AgentList({
  read,
  isMe,
}: {
  read: { data?: Agent[]; loading: boolean; error?: Error; reload: () => void };
  isMe: boolean;
}) {
  const router = useRouter();
  if (read.error) return <NoticeRow text="Agents didn’t load" onAction={read.reload} />;
  if (!read.data) return <LoadingRows count={2} />;
  if (!read.data.length)
    return (
      <View style={{ gap: space.s10, alignItems: 'center' }}>
        <Empty text="No agents yet" />
        {isMe ? (
          <Press
            accessibilityRole="button"
            accessibilityLabel="Hire an agent"
            onPress={() => router.push('/agent')}
            style={{ height: 40, paddingHorizontal: space.s18, borderRadius: radius.full, backgroundColor: colors.accent, justifyContent: 'center' }}
          >
            <Text variant="pill" color={colors.accentInk}>
              Hire an agent
            </Text>
          </Press>
        ) : null}
      </View>
    );
  return (
    <View>
      {read.data.map((a, i) => {
        const row = (
          <>
            <View
              style={{
                width: 46,
                height: 46,
                borderRadius: 15,
                backgroundColor: colors.accentBg,
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
              }}
            >
              <Image source={AGENT_ART} style={{ width: 40, height: 40 }} resizeMode="contain" accessibilityIgnoresInvertColors />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="rowTitle" numberOfLines={1}>
                {a.name}
              </Text>
              <Text variant="meta" numberOfLines={1}>
                {[a.custom ? 'Made by them' : a.role, a.metric].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Price variant="rowValue" tone={a.trades ? pnlTone(a.pnl30d) : undefined} figure="own">
                {a.trades ? signed(a.pnl30d) : '—'}
              </Price>
              <Text variant="meta">{`${a.trades} trade${a.trades === 1 ? '' : 's'} · 30d`}</Text>
            </View>
          </>
        );
        const style = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: space.s12, minHeight: 66 };
        return (
          <ListRise key={a.id} index={i} from={3}>
            {isMe ? (
              <Press accessibilityRole="button" accessibilityLabel={`Open ${a.name}`} onPress={() => router.push(`/agent/${a.id}`)} style={style}>
                {row}
              </Press>
            ) : (
              <View accessible accessibilityLabel={`${a.name}, ${a.metric}`} style={style}>
                {row}
              </View>
            )}
          </ListRise>
        );
      })}
    </View>
  );
}

/** An empty tab: the agent napping on a flat chart (2026-11-19 ChatGPT scene) over one line. */
function Empty({ text }: { text: string }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: space.s16, gap: space.s6 }}>
      <Image source={EMPTY_TAB_ART} style={{ width: 120, height: 120 }} resizeMode="contain" accessibilityIgnoresInvertColors />
      <Text variant="meta" align="center">
        {text}
      </Text>
    </View>
  );
}
