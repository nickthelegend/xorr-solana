/**
 * Home, in OKX Wallet's order (LAYOUT-BLUEPRINT §1): the search field, the balance with today's move, four actions,
 * getting started folded to one row, then Holdings · Watchlist · Movers rows, so the first screen shows money and the
 * market. Under them: calls from the person's crews (fomo's strip), the agent row, and one slot of XORR's own features.
 */
import React, { useEffect } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { repos } from '@/data';
import { system } from '@/data/system';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useHasHydrated, useStore } from '@/state/store';
import { selectionTick } from '@/ui/haptics';
import { AgentRow, useAgentStatus } from '@/shell/AgentStatus';
import { useCrewUnread } from '@/crew/CallWatcher';
import { Icon } from '@/design/Icon';
import {
  NoticeRow,
  Placeholder,
  Press,
  Price,
  QuickAction,
  Screen,
  SearchField,
  Sparkline,
  SplitFigure,
  Text,
  WalletMark,
  colors,
  money,
  percent,
  pnlTone,
  radius,
  size,
  space,
} from '@/ui';
import { HomeLists } from '@/home/HomeLists';
import { CrewCalls } from '@/home/CrewCalls';
import { FeatureSlot } from '@/home/FeatureSlot';
import { shortAddress } from '@/format';
import { todayChange } from '@/nav/home';
import { useDesktop } from '@/desktop/useDesktop';
import { WebHome } from '@/web/home/WebHome';
import { GettingStarted } from '@/home/GettingStarted';
import { useChecklist } from '@/home/useChecklist';
import { markHomePaint, scrollProbe, useRenderCount } from '@/perf/probe';
import { PullToFind } from '@/ui/PullToFind';
import { tourSeen } from '@/home/tour';
import { SimpleHome } from '@/home/SimpleHome';

export default function Home() {
  const desktop = useDesktop();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  if (tab) return <Redirect href={{ pathname: '/tools-home', params: { tab } }} />;
  // A desktop window gets the portfolio page (`src/web/home`); a phone keeps the simple Home.
  return desktop ? <WebHome /> : <SimpleHome />;
}
/** The purple-theme Home, kept beside the Sanctum-style prototype (`src/home/SimpleHome.tsx`) until the founder picks. */
export function LayoutHome() {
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
  const total = !balance.error && balance.data ? balance.data.total : null;
  // Today's move as a share of where the day started, from the recorded value history: real points only.
  const base = total !== null && change !== null ? total - change : null;
  const changePct = base && base > 0 && change !== null ? (change / base) * 100 : null;
  // Today's recorded values; a line is drawn only when they moved, since a flat line says nothing a figure does not.
  const spark = (history.data?.points ?? []).map((p) => p.totalUsd).filter((v) => Number.isFinite(v));
  return (
    <Screen tabBar>
      <PullToFind
        onOpen={() => router.push('/find')}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s16, paddingBottom: TAB_ROOM }}
        onLayout={markHomePaint}
        onScrollBeginDrag={probe.onScrollBeginDrag}
        onMomentumScrollEnd={probe.onMomentumScrollEnd}
      >
        {/* G2a, after OKX Wallet: the wallet mark, a search field rather than an icon, and the bell. */}
        <View style={{ height: size.headerRoot, flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
          {wallet ? (
            <Press
              testID="home-wallet"
              accessibilityRole="button"
              accessibilityLabel={`Wallet ${shortAddress(wallet.address, 4, 4)}. Open wallet`}
              hitHeight={size.hit}
              hitWidth={size.hit}
              onPress={() => router.push('/you')}
            >
              <WalletMark address={wallet.address} size={32} />
            </Press>
          ) : null}
          <SearchField
            placeholder="Stocks, perps, memes, markets"
            onPress={() => router.push('/find')}
            style={{ flex: 1 }}
            testID="home-search"
          />
          <Press
            testID="home-bell"
            accessibilityRole="button"
            accessibilityLabel={unread ? `Inbox, ${unread} new` : 'Inbox'}
            hitHeight={size.hit}
            hitWidth={size.hit}
            onPress={() => router.push('/inbox')}
            style={{
              width: size.headerButton,
              height: size.headerButton,
              borderRadius: radius.full,
              backgroundColor: colors.control,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="bell" size={18} color={colors.ink} />
            {unread ? (
              <View
                style={{
                  position: 'absolute',
                  top: 6,
                  right: 7,
                  width: 9,
                  height: 9,
                  borderRadius: 5,
                  backgroundColor: colors.accent,
                  borderWidth: 1.5,
                  borderColor: colors.control,
                }}
              />
            ) : null}
          </Press>
        </View>
        {/* The balance, left-aligned with its day move, and today's sparkline on the right when it has two points. */}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.s12 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Press
              accessibilityRole="button"
              accessibilityLabel="Balance. Open portfolio"
              hitHeight={size.hit}
              style={{ alignSelf: 'flex-start' }}
              onPress={() => router.push('/portfolio')}
            >
              <Text variant="label">Balance</Text>
            </Press>
            <Press
              testID="home-balance"
              accessibilityRole="button"
              accessibilityLabel={hidden ? 'Show balance' : 'Hide balance'}
              style={{ minHeight: space.s44, justifyContent: 'center', alignSelf: 'flex-start' }}
              onPress={() => {
                selectionTick();
                toggle();
                AccessibilityInfo.announceForAccessibility(hidden ? 'Balance shown' : 'Balance hidden');
              }}
            >
              {balance.loading ? (
                <Placeholder height={space.s44} width={200} />
              ) : (
                <SplitFigure variant="displayL">{total !== null ? money(total) : '\u2014'}</SplitFigure>
              )}
            </Press>
            {change !== null ? (
              <Price variant="pill" tone={pnlTone(change)}>
                {`${money(change, { signed: true })}${changePct !== null ? ` (${percent(changePct)})` : ''} today`}
              </Price>
            ) : null}
          </View>
          {spark.length >= 2 && Math.max(...spark) > Math.min(...spark) ? <Sparkline data={spark} width={96} height={40} style={{ marginBottom: space.s4 }} /> : null}
        </View>
        {balance.error ? <NoticeRow text={'Balance didn\u2019t load'} onAction={balance.reload} /> : null}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.s8 }}>
          <QuickAction icon="plus" label="Deposit" onPress={() => router.push('/deposit')} />
          <QuickAction icon="swap" label="Trade" primary onPress={() => router.push('/trade')} />
          <QuickAction icon="send" label="Send" onPress={() => router.push('/send')} />
          <QuickAction icon="sparkle" label="Agent" onPress={() => router.push('/agent-home')} />
        </View>
        <View>
          <GettingStarted list={checklist} />
          <HomeLists />
        </View>
        <CrewCalls />
        <AgentRow state={agent} />
        <FeatureSlot />
      </PullToFind>
    </Screen>
  );
}

/** The floating tab bar's height plus 12 (G1), so the last block clears it. */
const TAB_ROOM = 60 + space.s12 + space.s26;
