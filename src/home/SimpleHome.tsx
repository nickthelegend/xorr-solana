/**
 * Home, built to the Sanctum app's home (2026-11-18, PROTOTYPE on mono-proto; references in
 * grokbot/design-references/leader-refs/xorr-layout-study/sanctum): the mascot avatar with two round buttons, one
 * brand-coloured balance card with the balance centred, a soft chip and the XORR agent spilling out of its corner, two
 * grey pills, the assets as roomy rows with no dividers (name with its move inline, units under it, value on the right),
 * then Sanctum's Library cards as the strategies the agent can copy. Every figure is read live; nothing is filled in.
 */
import React, { useEffect } from 'react';
import { AccessibilityInfo, ScrollView, View } from 'react-native';
import { PullToFind } from '@/ui/PullToFind';
import { Image } from 'expo-image';
import { Redirect, useRouter } from 'expo-router';
import { repos } from '@/data';
import { system } from '@/data/system';
import { useAsync } from '@/data/useAsync';
import { useCachedAsync } from '@/data/cache';
import { useRetryOnReconnect } from '@/data/useRetryOnReconnect';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { logoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import { useHasHydrated, useStore } from '@/state/store';
import { selectionTick } from '@/ui/haptics';
import { useAgentStatus } from '@/shell/AgentStatus';
import { useCrewUnread } from '@/crew/CallWatcher';
import { useChatsBadge } from '@/chats/useChatsBadge';
import { Icon, type IconName } from '@/design/Icon';
import { todayChange } from '@/nav/home';
import { strategyMarket, type ListedStrategy } from '@/strategyMarket/api';
import { KIND_LABEL, VERDICT_LABEL, daysLive, returnPct } from '@/strategyMarket/format';
import { tourSeen } from '@/home/tour';
import { TourTarget } from '@/tour/TourTarget';
import { startTour, useTour } from '@/tour/store';
import { markHomePaint } from '@/perf/probe';
import {
  AssetMark,
  Placeholder,
  Press,
  Screen,
  Text,
  alpha,
  colors,
  money,
  percent,
  quantity,
  radius,
  size,
  space,
} from '@/ui';
import { profileApi } from '@/profile/api';
import { avatarFor } from '@/profile/avatars';
import { GlassIcon } from '@/ui/GlassIcon';
import { ListRise } from '@/ui/ListRise';
import { PopIn } from '@/ui/PopIn';
import { Rise } from '@/ui/Rise';
import { RollingNumber } from '@/ui/RollingNumber';

const AGENT_ART = require('../../assets/art/agent-avatar.png');
const CARD_ART = [
  require('../../assets/art/strategy-candles.png'),
  require('../../assets/art/luck-dice.png'),
  require('../../assets/art/verified.png'),
] as const;

const NAMES: Record<string, string> = { USDC: 'USD Coin', SOL: 'Solana' };
/** Sanctum's short names: "NVIDIA", "Tesla", "SPDR S&P 500", without the token and company suffixes. */
const shortName = (name: string) =>
  name
    .replace(/\s+xStock$/i, '')
    .replace(/\s+(Inc\.?|Corporation|Corp\.?|Holdings|Platforms|Company|Co\.?|Ltd\.?|ETF Trust|Trust|Class [A-Z])$/gi, '')
    .replace(/\s+(Inc\.?|Corporation|Platforms|Holdings)$/gi, '')
    .trim();

export function SimpleHome() {
  const router = useRouter();
  const hydrated = useHasHydrated();
  const wallet = useStore((s) => s.wallet);
  const walletChecked = useStore((s) => s.walletChecked);
  const hidden = useStore((s) => s.balancesHidden);
  const toggle = useStore((s) => s.toggleBalancesHidden);
  const balance = useAsync(() => repos.portfolio.balance(), [wallet?.address]);
  const history = useAsync(() => system.portfolioHistory('1D'), [wallet?.address]);
  const stocks = useCachedAsync('xstocks', () => system.xstocks(), []);
  const agent = useAgentStatus();
  const unread = useCrewUnread((s) => s.unread);
  const chats = useChatsBadge();
  const strategies = useCachedAsync('home:strategies', () => strategyMarket.list({ sort: 'forward_return' }), []);
  useFreshOnReturn(balance);
  useFreshOnReturn(history);
  useRetryOnReconnect(balance, history, stocks, strategies);
  const signedIn = !!wallet;
  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The first time Home opens signed in on this phone, the guided walkthrough starts once the screen has risen in.
    void tourSeen().then((seen) => {
      if (alive && !seen && !useTour.getState().active) timer = setTimeout(startTour, 700);
    });
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [signedIn]);

  const held = (balance.data?.holdings ?? []).filter((h) => h.units > 0);
  // Nothing held yet: the most-traded stocks, live, so the first screen is still a market and not an empty card.
  const popular =
    !balance.loading && !held.length
      ? [...(stocks.data?.rows ?? [])]
          .filter((r) => r.price != null)
          .sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0))
          .slice(0, 4)
      : [];
  const logos = useLogos([...held.map((h) => h.symbol), ...popular.map((r) => r.symbol)]);
  const me = useCachedAsync('profile:me', () => profileApi.me().catch(() => null), []);
  if (hydrated && walletChecked && !wallet) return <Redirect href="/welcome" />;

  const change = !history.loading && !history.error ? todayChange(history.data?.points, new Date()) : null;
  const total = !balance.error && balance.data ? balance.data.total : null;
  const base = total !== null && change !== null ? total - change : null;
  const changePct = base && base > 0 && change !== null ? (change / base) * 100 : null;
  const running = agent.label === 'Running';
  const dayChange = new Map((stocks.data?.rows ?? []).map((r) => [r.symbol, r.change24hPct]));
  const cards = (strategies.data?.strategies ?? []).slice(0, 4);
  const inkOnCard = colors.brandCardInk;

  return (
    <Screen tabBar>
      {/* Pull down past the top to search (2026-11-19, as the old Home did and Clashy v2 does); the look is unchanged. */}
      <PullToFind onOpen={() => router.push('/find')} onLayout={markHomePaint} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 140 }}>
        {/* Sanctum's top row: the mascot avatar (the wallet), and two round light buttons. */}
        <Rise index={0} style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <TourTarget id="home-wallet">
            <Press
              testID="home-wallet"
              accessibilityRole="button"
              accessibilityLabel="Open wallet"
              hitHeight={size.hit}
              hitWidth={size.hit}
              onPress={() => router.push('/you')}
              style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.brandCard, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}
            >
              {/* The avatar they picked settles in once; a new pick re-keys it. */}
              <PopIn key={me.data?.avatar ?? 'agent'}>
                <Image source={avatarFor(me.data?.avatar) ?? AGENT_ART} style={{ width: 40, height: 40 }} contentFit="cover" />
              </PopIn>
            </Press>
          </TourTarget>
          {/* Clashy's greeting (2026-11-19): who this is, once they have picked a handle. */}
          <View style={{ flex: 1, marginLeft: space.s10, minWidth: 0 }}>
            {me.data?.handle ? (
              <>
                <Text variant="meta" numberOfLines={1}>
                  gm,
                </Text>
                <Text variant="rowTitle" numberOfLines={1}>
                  {`@${me.data.handle}`}
                </Text>
              </>
            ) : null}
          </View>
          <RoundButton icon="gift" label="Invite friends" onPress={() => router.push('/invite')} />
          {/* Chats (2026-11-21): your clubs, conversations and agents, Telegram's list; the count is what you have not read. */}
          <RoundButton
            icon="chat"
            label={chats ? `Chats, ${chats} unread` : 'Chats'}
            count={chats}
            testID="home-chats"
            onPress={() => router.push('/chats' as never)}
          />
          <RoundButton
            icon={unread ? 'bell' : 'gear'}
            label={unread ? `Inbox, ${unread} new` : 'Settings'}
            dot={!!unread}
            onPress={() => router.push(unread ? '/inbox' : '/you')}
          />
        </Rise>

        {/* The one brand-coloured card: the balance centred, today's move, the agent's chip; the agent spills out. */}
        <Rise index={1} style={{ marginTop: space.s10 }}>
          <TourTarget id="home-balance">
            <Press
              testID="home-balance"
              accessibilityRole="button"
              accessibilityLabel={hidden ? 'Show balance' : 'Hide balance'}
              onPress={() => {
                selectionTick();
                toggle();
                AccessibilityInfo.announceForAccessibility(hidden ? 'Balance shown' : 'Balance hidden');
              }}
              style={{
                height: 212,
                borderRadius: 28,
                backgroundColor: colors.brandCard,
                alignItems: 'center',
                paddingTop: space.s38,
                gap: space.s4,
              }}
            >
              {balance.loading ? (
                <Placeholder height={space.s44} width={180} />
              ) : (
                // The balance rolls in at its true value, and hands changed digits over when money moves.
                <RollingNumber value={total !== null ? money(total) : '—'} variant="displayL" color={inkOnCard} split roll />
              )}
              <Text variant="meta" color={alpha(inkOnCard, 0.72)}>
                {hidden
                  ? 'Balance hidden'
                  : change !== null
                    ? `${money(change, { signed: true })}${changePct !== null ? ` (${percent(changePct)})` : ''} today`
                    : balance.error
                      ? 'Balance didn’t load'
                      : 'Your money, on Solana'}
              </Text>
              <Press
                accessibilityRole="button"
                accessibilityLabel="Open your agent"
                onPress={() => router.push('/agent-home')}
                style={{
                  marginTop: space.s12,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.s6,
                  height: 30,
                  paddingHorizontal: space.s12,
                  borderRadius: radius.full,
                  backgroundColor: alpha(inkOnCard, 0.14),
                }}
              >
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: running ? colors.up : alpha(inkOnCard, 0.45) }} />
                <Text variant="label" color={inkOnCard}>
                  {running ? 'Agent trading' : agent.label === 'Checking' ? 'Checking your agent' : 'Agent paused'}
                </Text>
              </Press>
            </Press>
          </TourTarget>
          {/* Sanctum's mascot spills over the card's lower left edge. */}
          <Image
            source={AGENT_ART}
            pointerEvents="none"
            style={{ position: 'absolute', left: -18, bottom: -26, width: 118, height: 118 }}
            contentFit="contain"
            accessibilityIgnoresInvertColors
          />
        </Rise>

        {/* Sanctum's two grey pills. */}
        <Rise index={2} style={{ marginTop: space.s34 }}>
          <TourTarget id="home-actions" style={{ flexDirection: 'row', gap: space.s10 }}>
            <Pill icon="plus" label="Add money" onPress={() => router.push('/deposit')} />
            <Pill icon="swap" label="Trade" onPress={() => router.push('/trade')} />
          </TourTarget>
        </Rise>

        {/* The assets, Sanctum's roomy rows, arriving one after another. */}
        <View style={{ marginTop: space.s16 }}>
          {balance.loading ? (
            <Placeholder height={64} />
          ) : held.length ? (
            held.map((h, i) => (
              <ListRise key={h.symbol} index={i} from={3}>
                <AssetRow
                  mark={<AssetMark gradient={assetGradient(h.symbol)} {...logoProps(logos, h.symbol)} size={40} />}
                  name={NAMES[h.symbol] ?? h.symbol}
                  move={dayChange.get(h.symbol) ?? null}
                  sub={`${quantity(h.units, h.symbol === 'USDC' ? 2 : 4)} ${h.symbol}`}
                  value={money(h.usd)}
                  onPress={() => router.push('/portfolio')}
                />
              </ListRise>
            ))
          ) : (
            <>
              <Rise index={3}>
                <Text variant="section" style={{ marginBottom: space.s4 }}>
                  Popular to start
                </Text>
              </Rise>
              {popular.map((r, i) => (
                <ListRise key={r.symbol} index={i} from={3}>
                  <AssetRow
                    mark={<AssetMark gradient={assetGradient(r.symbol)} {...logoProps(logos, r.symbol)} size={40} />}
                    name={shortName(r.name)}
                    move={r.change24hPct}
                    sub={`${r.symbol} · stock`}
                    value={money(r.price!)}
                    onPress={() => router.push({ pathname: '/venue-market', params: { kind: 'stocks', venue: 'jupiter', market: r.symbol } })}
                  />
                </ListRise>
              ))}
            </>
          )}
        </View>

        {/* Sanctum's Library cards, as the strategies the agent can copy, each with its live record. */}
        <View style={{ marginTop: space.s24 }}>
          <Rise index={4} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: space.s12 }}>
            <Text variant="section" style={{ flex: 1 }}>
              Copy a strategy
            </Text>
            <Press accessibilityRole="link" accessibilityLabel="See all strategies" hitHeight={size.hit} onPress={() => router.push('/market')}>
              <Text variant="meta" color={colors.ink}>
                See all
              </Text>
            </Press>
          </Rise>
          {strategies.loading && !strategies.data ? (
            <Placeholder height={200} />
          ) : cards.length ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: space.s12, paddingHorizontal: space.gutter }}
              style={{ marginHorizontal: -space.gutter }}
            >
              {cards.map((s, i) => (
                <ListRise key={s.id} index={i} from={4}>
                  <StrategyCard s={s} index={i} rank={i + 1} onPress={() => router.push({ pathname: '/market/[id]', params: { id: s.id } })} />
                </ListRise>
              ))}
            </ScrollView>
          ) : (
            <Text variant="meta">{strategies.error ? 'Strategies didn’t load' : 'No strategies listed yet'}</Text>
          )}
        </View>
      </PullToFind>
    </Screen>
  );
}

function RoundButton({
  icon,
  label,
  dot,
  count,
  testID,
  onPress,
}: {
  icon: IconName;
  label: string;
  dot?: boolean;
  /** An unread count in a lavender pill on the button's corner (the chat bubble). */
  count?: number;
  testID?: string;
  onPress: () => void;
}) {
  return (
    <Press
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitHeight={size.hit}
      hitWidth={size.hit}
      onPress={onPress}
      style={{
        width: 40,
        height: 40,
        marginLeft: space.s8,
        borderRadius: 20,
        backgroundColor: colors.control,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={icon} size={18} color={colors.ink} />
      {dot ? (
        <View style={{ position: 'absolute', top: 8, right: 9, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brandLavender }} />
      ) : null}
      {count ? (
        <View
          style={{
            position: 'absolute',
            top: -4,
            right: -6,
            minWidth: 20,
            height: 20,
            paddingHorizontal: space.s4,
            borderRadius: radius.full,
            borderWidth: 2,
            borderColor: colors.bg,
            backgroundColor: colors.accent,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text variant="label" color={colors.accentInk}>
            {count > 99 ? '99+' : String(count)}
          </Text>
        </View>
      ) : null}
    </Press>
  );
}

function Pill({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        flex: 1,
        height: 48,
        borderRadius: radius.full,
        backgroundColor: colors.control,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: space.s8,
      }}
    >
      <Icon name={icon} size={18} color={colors.ink} />
      <Text variant="button">{label}</Text>
    </Press>
  );
}

/** Sanctum's asset row: the logo, the name with its move inline in green or red, units under it, the value right. */
function AssetRow({
  mark,
  name,
  move,
  sub,
  value,
  onPress,
}: {
  mark: React.ReactNode;
  name: string;
  move: number | null;
  sub: string;
  value: string;
  onPress: () => void;
}) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${value}`}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s12 }}
    >
      {mark}
      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.s6 }}>
          <Text variant="rowTitle" numberOfLines={1} style={{ flexShrink: 1 }}>
            {name}
          </Text>
          {move != null ? (
            <Text variant="meta" color={move > 0 ? colors.up : move < 0 ? colors.down : colors.ink55} style={{ fontVariant: ['tabular-nums'] }}>
              {percent(move)}
            </Text>
          ) : null}
        </View>
        <Text variant="meta" numberOfLines={1}>
          {sub}
        </Text>
      </View>
      <Text variant="rowValue" figure="own">
        {value}
      </Text>
    </Press>
  );
}

/** One of Sanctum's Library cards: a colour block with the art up top and the title at the foot. */
/** Gold, silver and bronze for the top three of a ranked list (2026-11-19, Clashy's tier cards). */
const MEDAL = ['medal-gold', 'medal-silver', 'medal-bronze'] as const;

export function StrategyCard({ s, index, rank, onPress }: { s: ListedStrategy; index: number; rank?: number; onPress: () => void }) {
  const brand = index === 0;
  const ink = brand ? colors.brandCardInk : colors.ink;
  const r = s.forward.returnPct;
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${s.title}, ${returnPct(r)} forward`}
      onPress={onPress}
      style={{
        width: 216,
        height: 232,
        borderRadius: 24,
        backgroundColor: brand ? colors.brandCard : colors.surfaceAlt,
        padding: space.s16,
        justifyContent: 'flex-end',
        overflow: 'hidden',
      }}
    >
      <Image
        source={CARD_ART[index % CARD_ART.length]}
        style={{ position: 'absolute', top: 10, alignSelf: 'center', width: 132, height: 120 }}
        contentFit="contain"
        accessibilityIgnoresInvertColors
      />
      {rank && rank <= 3 ? (
        // The medal settles in once, a beat after its card.
        <PopIn index={index + 1} style={{ position: 'absolute', top: 12, left: 12 }}>
          <View accessibilityLabel={`Ranked ${rank}`}>
            <GlassIcon name={MEDAL[rank - 1]!} size={34} />
          </View>
        </PopIn>
      ) : null}
      <Text variant="label" color={alpha(ink, 0.7)} numberOfLines={1}>
        {[KIND_LABEL[s.instrument.kind], daysLive(s.forward.daysLive), s.luck ? VERDICT_LABEL[s.luck.verdict] : null]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      <Text variant="section" color={ink} numberOfLines={2}>
        {s.title}
      </Text>
      <Text
        variant="meta"
        color={brand ? ink : r > 0 ? colors.up : r < 0 ? colors.down : colors.ink55}
        style={{ marginTop: space.s2, fontVariant: ['tabular-nums'] }}
      >
        {`${returnPct(r)} since listed`}
      </Text>
    </Press>
  );
}
