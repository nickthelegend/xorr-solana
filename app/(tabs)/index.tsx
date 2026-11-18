/** Home carries only the balance, today's change, positions, agent status and up to three suggestions. */
import React, { useEffect } from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { AccessibilityInfo, View } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { repos } from '@/data';
import { system } from '@/data/system';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useHasHydrated, useStore } from '@/state/store';
import { selectionTick } from '@/ui/haptics';
import { AgentStatus, useAgentStatus } from '@/shell/AgentStatus';
import { PositionsStrip } from '@/shell/PositionsStrip';
import { useCrewUnread } from '@/crew/CallWatcher';
import { logoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import { Icon } from '@/design/Icon';
import {
  AssetMark,
  InlineError,
  LoadingRows,
  Placeholder,
  Press,
  Price,
  Row,
  Screen,
  SheetCard,
  Text,
  colors,
  money,
  percent,
  pnlTone,
  price,
  radius,
  size,
  Money,
  WalletMark,
  space,
} from '@/ui';
import { todayChange } from '@/nav/home';
import { TopCalls } from '@/home/TopCalls';
import { useDesktop } from '@/desktop/useDesktop';
import { WebHome } from '@/web/home/WebHome';
import { GettingStarted } from '@/home/GettingStarted';
import { useChecklist } from '@/home/useChecklist';
import { markHomePaint, scrollProbe, useRenderCount } from '@/perf/probe';
import { PullToFind } from '@/ui/PullToFind';
import { tourSeen } from '@/home/tour';

export default function Home() {
  const desktop = useDesktop();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  if (tab) return <Redirect href={{ pathname: '/tools-home', params: { tab } }} />;
  // A desktop window gets the portfolio page (`src/web/home`); a phone keeps the simple Home.
  return desktop ? <WebHome /> : <SimpleHome />;
}
function SimpleHome() {
  useRenderCount('Home');
  const router = useRouter();
  const hydrated = useHasHydrated();
  const wallet = useStore((s) => s.wallet);
  const walletChecked = useStore((s) => s.walletChecked);
  const hidden = useStore((s) => s.balancesHidden);
  const toggle = useStore((s) => s.toggleBalancesHidden);
  const balance = useAsync(() => repos.portfolio.balance(), [wallet?.address]);
  const history = useAsync(() => system.portfolioHistory('1D'), [wallet?.address]);
  const agent = useAgentStatus();
  const unread = useCrewUnread((s) => s.unread);
  useFreshOnReturn(balance);
  useFreshOnReturn(history);
  const change =
    !history.loading && !history.error ? todayChange(history.data?.points, new Date()) : null;
  const checklist = useChecklist();
  // While the getting-started list is up it carries funding and the agent's limits; the suggestions do not repeat them.
  const suggestions = [
    ...(balance.data?.cash === 0 && !checklist.open
      ? [{ label: 'Add funds to start trading', href: '/deposit', icon: 'plus' as const }]
      : []),
    ...(agent.data?.standing === 'none' && !checklist.open
      ? [{ label: 'Set your agent’s limits', href: '/delegate', icon: 'shield' as const }]
      : []),
    ...(agent.data?.stopped?.stopped
      ? [{ label: 'Review your paused agent', href: '/agent', icon: 'bot' as const }]
      : []),
  ].slice(0, 3);
  const probe = scrollProbe('home-scroll');
  // The first time Home opens signed in on this phone, the three-card tour comes first.
  const signedIn = !!wallet;
  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    void tourSeen().then((seen) => {
      if (alive && !seen) router.push('/tour');
    });
    return () => {
      alive = false;
    };
  }, [signedIn, router]);
  if (hydrated && walletChecked && !wallet) return <Redirect href="/welcome" />;
  return (
    <Screen tabBar>
      <PullToFind
        onOpen={() => router.push('/find')}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s26, paddingBottom: space.s26 }}
        onLayout={markHomePaint}
        onScrollBeginDrag={probe.onScrollBeginDrag}
        onMomentumScrollEnd={probe.onMomentumScrollEnd}
      >
        {/* The head: who you are, search, the inbox and the one way to add money. */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
          <Press
            accessibilityRole="button"
            accessibilityLabel="Open You"
            onPress={() => router.navigate('/you')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10, flex: 1 }}
          >
            {wallet?.address ? <WalletMark address={wallet.address} size={38} /> : null}
            <View>
              <Text variant="secondarySm" color={colors.ink45}>
                gm,
              </Text>
              <Text variant="rowPrimary" figure="market" numberOfLines={1}>
                {wallet?.address ? `${wallet.address.slice(0, 4)}…${wallet.address.slice(-4)}` : 'XORR'}
              </Text>
            </View>
          </Press>
          <HeadButton icon="search" label="Find a market, crew or screen" onPress={() => router.push('/find')} />
          <HeadButton
            icon="bell"
            label={unread ? `Inbox, ${unread} new` : 'Inbox'}
            dot={!!unread}
            onPress={() => router.push('/inbox')}
          />
          <Press
            accessibilityRole="button"
            accessibilityLabel="Add money"
            onPress={() => router.push('/deposit')}
            style={{
              height: HEAD_H,
              paddingHorizontal: space.s16,
              borderRadius: radius.full,
              backgroundColor: colors.accent,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text variant="control" color={colors.accentInk}>
              Add
            </Text>
          </Press>
        </View>
        <View style={{ gap: space.s4, marginTop: -space.s8 }}>
          <Press
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show balance' : 'Hide balance'}
            style={{ justifyContent: 'center' }}
            onPress={() => {
              selectionTick();
              toggle();
              AccessibilityInfo.announceForAccessibility(hidden ? 'Balance shown' : 'Balance hidden');
            }}
          >
            <Text variant="secondary" color={colors.ink55}>
              Net worth
            </Text>
            {balance.loading ? (
              <Placeholder height={56} width={200} />
            ) : (
              <Money
                text={!balance.error && balance.data ? money(balance.data.total) : '—'}
                variant="heroAmount"
                own
              />
            )}
          </Press>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8, flexWrap: 'wrap' }}>
            {change !== null ? (
              <View
                style={{
                  paddingHorizontal: space.s6,
                  paddingVertical: space.s2,
                  borderRadius: radius.glyph,
                  backgroundColor: change > 0 ? colors.upBg : change < 0 ? colors.downBg : colors.neutralBg,
                }}
              >
                <Price variant="secondary" figure="own" tone={change === 0 ? 'neutral' : change > 0 ? 'up' : 'down'}>
                  {`${change > 0 ? '+' : ''}${money(change)}`}
                </Price>
              </View>
            ) : null}
            {change !== null ? (
              <Text variant="secondary" color={colors.ink55}>
                today
              </Text>
            ) : null}
          </View>
          {!balance.error && balance.data ? (
            <Text variant="secondarySm" color={colors.ink45} figure="own">
              {`Cash ${money(balance.data.cash)} · Holdings ${money(balance.data.holdings.reduce((t, h) => t + h.usd, 0))}${balance.data.agents ? ` · Agents ${money(balance.data.agents)}` : ''}`}
            </Text>
          ) : null}
          {balance.error ? <InlineError error={balance.error} onRetry={balance.reload} /> : null}
        </View>
        <TopCalls />
        <GettingStarted list={checklist} />
        <AgentStatus state={agent} />
        {suggestions.length ? (
          <View style={{ gap: space.s8 }}>
            {suggestions.map((s) => (
              <Press
                key={s.href}
                accessibilityRole="button"
                accessibilityLabel={s.label}
                onPress={() => router.push(s.href as never)}
              >
                <SheetCard
                  padding={space.s16}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}
                >
                  <Icon name={s.icon} size={20} color={colors.ink70} />
                  <Text variant="rowPrimary" style={{ flex: 1 }}>
                    {s.label}
                  </Text>
                  <Icon name="chevron" size={14} color={colors.ink38} />
                </SheetCard>
              </Press>
            ))}
          </View>
        ) : null}
        <Press
          accessibilityRole="button"
          accessibilityLabel="Swipe the market: buy, skip or watch, card by card"
          onPress={() => router.push('/deck')}
          testID="home-deck"
        >
          <SheetCard
            padding={space.s16}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.s14 }}
          >
            <DeckGlyph />
            <View style={{ flex: 1, gap: space.s2 }}>
              <Text variant="rowPrimary">Swipe the market</Text>
              <Text variant="secondarySm" color={colors.ink55}>
                Right to buy, left to skip, up to watch
              </Text>
            </View>
            <Icon name="chevron" size={14} color={colors.ink38} />
          </SheetCard>
        </Press>
        <PositionsStrip />
        <Movers />
      </PullToFind>
    </Screen>
  );
}

/** Three cards fanned like the deck they open: a still picture, not an animation. */
const HEAD_H = 38;

/** A round button in the head: the chip surface, the icon in full ink. */
function HeadButton({
  icon,
  label,
  dot = false,
  onPress,
}: {
  icon: 'search' | 'bell';
  label: string;
  dot?: boolean;
  onPress: () => void;
}) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      hitHeight={space.s44}
      onPress={onPress}
      style={{
        width: HEAD_H,
        height: HEAD_H,
        borderRadius: radius.full,
        backgroundColor: colors.chip,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={icon} size={18} color={colors.ink} />
      {dot ? (
        <View
          style={{
            position: 'absolute',
            top: 8,
            right: 9,
            width: 7,
            height: 7,
            borderRadius: radius.full,
            backgroundColor: colors.accent,
          }}
        />
      ) : null}
    </Press>
  );
}

function DeckGlyph() {
  // Two cards fanned behind a front card that carries a line of a chart: the deck it opens, drawn rather than a blank tile.
  return (
    <Svg width={44} height={44} viewBox="0 0 44 44" accessibilityElementsHidden importantForAccessibility="no">
      <Rect x={9} y={6} width={22} height={30} rx={6} fill={colors.control} stroke={colors.ghostBorder} transform="rotate(-14 20 21)" />
      <Rect x={13} y={6} width={22} height={30} rx={6} fill={colors.control} stroke={colors.ghostBorder} transform="rotate(12 24 21)" />
      <Rect x={11} y={7} width={22} height={30} rx={6} fill={colors.surfaceAlt} stroke={colors.selectedBorder} />
      <Path
        d="M14.5 29 L18.5 24.5 L21.5 26.5 L25.5 19 L29.5 21"
        fill="none"
        stroke={colors.accent}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={29.5} cy={21} r={1.8} fill={colors.brandMint} />
    </Svg>
  );
}

/**
 * Today's biggest xStock moves, live. A new account's Home has something real to tap. Memoised: it takes no props, so
 * Home's own reads landing (balance, history, the agent, the checklist) no longer re-render its rows.
 */
const Movers = React.memo(function Movers() {
  useRenderCount('Home.Movers');
  const router = useRouter();
  const state = useAsync(() => system.xstocks(), []);
  useFreshOnReturn(state);
  const rows = (state.data?.rows ?? [])
    .filter((r) => r.price !== null && r.change24hPct !== null)
    .sort((a, b) => Math.abs(b.change24hPct!) - Math.abs(a.change24hPct!))
    .slice(0, 4);
  const logos = useLogos(rows.map((r) => r.symbol));
  if (state.error) return <InlineError label="Movers" error={state.error} onRetry={state.reload} />;
  if (!state.loading && !rows.length) return null;
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="cardTitle">Top movers</Text>
        <Press
          accessibilityRole="button"
          accessibilityLabel="See all stocks"
          hitHeight={space.s44}
          onPress={() => router.push('/discover')}
        >
          <Text variant="control" color={colors.ink55}>
            See all
          </Text>
        </Press>
      </View>
      {state.loading ? (
        <LoadingRows count={4} />
      ) : (
        rows.map((r) => (
          <Row
            key={r.address}
            figure="market"
            left={
              <AssetMark
                gradient={assetGradient(r.symbol)}
                {...logoProps(logos, r.symbol)}
                size={size.mark}
              />
            }
            title={r.symbol}
            secondary={r.name.replace(/\s*xStock$/i, '')}
            value={price(r.price!)}
            delta={percent(r.change24hPct!)}
            deltaTone={pnlTone(r.change24hPct!, 1)}
            onPress={() =>
              router.push({
                pathname: '/venue-market',
                params: { kind: 'stocks', venue: 'jupiter', market: r.symbol },
              })
            }
          />
        ))
      )}
    </View>
  );
});
