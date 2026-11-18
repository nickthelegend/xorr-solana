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
  WalletMark,
  LoadingRows,
  Placeholder,
  Press,
  Price,
  QuickAction,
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
  space,
} from '@/ui';
import { shortAddress } from '@/format';
import { todayChange } from '@/nav/home';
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
        <View style={{ gap: space.s4 }}>
          <View
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            {/* The wallet as the reference's selected chip: its identicon and short address, filled, white words. */}
            {wallet ? (
              <Press
                accessibilityRole="button"
                accessibilityLabel={`Wallet ${shortAddress(wallet.address, 4, 4)}. Open profile`}
                hitHeight={space.s44}
                onPress={() => router.push('/profile')}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.s8,
                  height: size.pillH,
                  paddingLeft: space.s6,
                  paddingRight: space.s14,
                  borderRadius: radius.full,
                  backgroundColor: colors.chip,
                }}
              >
                <WalletMark address={wallet.address} size={22} />
                <Text variant="control">{shortAddress(wallet.address, 4, 4)}</Text>
              </Press>
            ) : (
              <View />
            )}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s18 }}>
              <Press
                accessibilityRole="button"
                accessibilityLabel="Find a market, crew or screen"
                hitHeight={space.s44}
                onPress={() => router.push('/find')}
              >
                <Icon name="search" size={21} color={colors.ink65} />
              </Press>
              <Press
                accessibilityRole="button"
                accessibilityLabel={unread ? `Inbox, ${unread} new` : 'Inbox'}
                hitHeight={space.s44}
                onPress={() => router.push('/inbox')}
              >
                <Icon name="bell" size={21} color={colors.ink65} />
                {unread ? (
                  <View
                    style={{
                      position: 'absolute',
                      top: -2,
                      right: -2,
                      width: 9,
                      height: 9,
                      borderRadius: 5,
                      backgroundColor: colors.accent,
                      borderWidth: 1.5,
                      borderColor: colors.bg,
                    }}
                  />
                ) : null}
              </Press>
            </View>
          </View>
          <Press
            accessibilityRole="button"
            accessibilityLabel="Total balance. Open portfolio"
            style={{ marginTop: space.s18, alignSelf: 'flex-start' }}
            onPress={() => router.push('/portfolio')}
          >
            <Text variant="secondary" color={colors.ink55}>
              Balance
            </Text>
          </Press>
          <Press
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show balance' : 'Hide balance'}
            style={{ minHeight: space.s44, justifyContent: 'center' }}
            onPress={() => {
              selectionTick();
              toggle();
              AccessibilityInfo.announceForAccessibility(
                hidden ? 'Balance shown' : 'Balance hidden',
              );
            }}
          >
            {balance.loading ? (
              <Placeholder height={space.s44} width={200} />
            ) : (
              <Price variant="heroBalance" numberOfLines={1} adjustsFontSizeToFit>
                {!balance.error && balance.data ? money(balance.data.total) : '—'}
              </Price>
            )}
          </Press>
          {change !== null ? (
            <Price variant="secondary" tone={change === 0 ? 'neutral' : change > 0 ? 'up' : 'down'}>
              {`${change > 0 ? '+' : ''}${money(change)} today`}
            </Price>
          ) : null}
          {balance.error ? <InlineError error={balance.error} onRetry={balance.reload} /> : null}
        </View>
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            paddingHorizontal: space.s8,
          }}
        >
          <QuickAction icon="plus" label="Deposit" onPress={() => router.push('/deposit')} />
          <QuickAction icon="swap" label="Trade" primary onPress={() => router.push('/trade')} />
          <QuickAction icon="send" label="Send" onPress={() => router.push('/send')} />
          <QuickAction icon="sparkle" label="Agent" onPress={() => router.push('/agent-home')} />
        </View>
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
      <Circle cx={29.5} cy={21} r={1.8} fill={colors.ink} />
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
