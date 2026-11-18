/**
 * Home, simple (2026-11-18, PROTOTYPE on mono-proto), after the Sanctum app's home: the wallet's avatar with two round
 * buttons, one black balance card with the XORR agent peeking in and what it is doing, two grey pill buttons, the
 * holdings as plain rows, and the strategies the agent can copy, proven on chain. Nothing else: search, the market
 * lists and the feature cards live on the Markets tab and in the "+" sheet.
 */
import React, { useEffect } from 'react';
import { AccessibilityInfo, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { Redirect, useRouter } from 'expo-router';
import { repos } from '@/data';
import { system } from '@/data/system';
import { useAsync } from '@/data/useAsync';
import { useCachedAsync } from '@/data/cache';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useHasHydrated, useStore } from '@/state/store';
import { selectionTick } from '@/ui/haptics';
import { useAgentStatus } from '@/shell/AgentStatus';
import { useCrewUnread } from '@/crew/CallWatcher';
import { Icon, type IconName } from '@/design/Icon';
import { Holdings } from '@/home/HomeLists';
import { todayChange } from '@/nav/home';
import { strategyMarket, type ListedStrategy } from '@/strategyMarket/api';
import { KIND_LABEL, VERDICT_LABEL, daysLive, returnPct } from '@/strategyMarket/format';
import { tourSeen } from '@/home/tour';
import { markHomePaint } from '@/perf/probe';
import {
  ListRow,
  Placeholder,
  Press,
  Screen,
  SectionHeader,
  SplitFigure,
  Text,
  WalletMark,
  alpha,
  colors,
  money,
  percent,
  pnlTone,
  radius,
  size,
  space,
} from '@/ui';

const AGENT_ART = require('../../assets/art/agent-avatar.png');

export function SimpleHome() {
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
  const strategies = useCachedAsync('home:strategies', () => strategyMarket.list({ sort: 'forward_return' }), []);
  useFreshOnReturn(balance);
  useFreshOnReturn(history);
  const change = !history.loading && !history.error ? todayChange(history.data?.points, new Date()) : null;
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
  const base = total !== null && change !== null ? total - change : null;
  const changePct = base && base > 0 && change !== null ? (change / base) * 100 : null;
  const running = agent.label === 'Running';
  const top = (strategies.data?.strategies ?? []).slice(0, 3);

  return (
    <Screen tabBar>
      <ScrollView
        onLayout={markHomePaint}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 140, gap: space.s16 }}
      >
        {/* Sanctum's top row: the avatar opens the wallet; two round buttons on the right. */}
        <View style={{ height: 52, flexDirection: 'row', alignItems: 'center' }}>
          {wallet ? (
            <Press
              testID="home-wallet"
              accessibilityRole="button"
              accessibilityLabel="Open wallet"
              hitHeight={size.hit}
              hitWidth={size.hit}
              onPress={() => router.push('/you')}
            >
              <WalletMark address={wallet.address} size={38} />
            </Press>
          ) : null}
          <View style={{ flex: 1 }} />
          <RoundButton icon="gift" label="Invite friends" onPress={() => router.push('/invite')} />
          <RoundButton
            icon="bell"
            label={unread ? `Inbox, ${unread} new` : 'Inbox'}
            dot={!!unread}
            onPress={() => router.push('/inbox')}
          />
        </View>

        {/* The one filled card: the balance, today's move, and the agent at work, peeking in from the corner. */}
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
            height: 196,
            borderRadius: radius.panelLg,
            backgroundColor: colors.accent,
            overflow: 'hidden',
            alignItems: 'center',
            paddingTop: space.s30,
            gap: space.s6,
          }}
        >
          <Image
            source={AGENT_ART}
            style={{ position: 'absolute', left: -14, bottom: -22, width: 112, height: 112 }}
            contentFit="contain"
            accessibilityIgnoresInvertColors
          />
          {balance.loading ? (
            <Placeholder height={space.s44} width={180} />
          ) : (
            <SplitFigure variant="displayL" color={colors.accentInk}>
              {total !== null ? money(total) : '—'}
            </SplitFigure>
          )}
          <Text variant="meta" color={alpha(colors.accentInk, 0.62)}>
            {change !== null
              ? `${money(change, { signed: true })}${changePct !== null ? ` (${percent(changePct)})` : ''} today`
              : balance.error
                ? 'Balance didn’t load · tap Retry below'
                : 'Your money, on Solana'}
          </Text>
          <Press
            accessibilityRole="button"
            accessibilityLabel="Open your agent"
            onPress={() => router.push('/agent-home')}
            style={{
              marginTop: space.s10,
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.s6,
              height: 30,
              paddingHorizontal: space.s12,
              borderRadius: radius.full,
              backgroundColor: alpha(colors.accentInk, 0.12),
            }}
          >
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: running ? colors.up : alpha(colors.accentInk, 0.4) }} />
            <Text variant="label" color={colors.accentInk}>
              {running ? 'Agent trading' : agent.label === 'Checking' ? 'Checking your agent' : 'Agent paused'}
            </Text>
          </Press>
        </Press>

        {/* Sanctum's two grey pills. */}
        <View style={{ flexDirection: 'row', gap: space.s10 }}>
          <Pill icon="plus" label="Add money" onPress={() => router.push('/deposit')} />
          <Pill icon="swap" label="Trade" onPress={() => router.push('/trade')} />
        </View>

        <Holdings />

        {/* The agentic part: strategies the agent can copy, each with its live record. */}
        <View>
          <SectionHeader title="Strategies to copy" action="See all" onAction={() => router.push('/market')} />
          {strategies.loading && !strategies.data ? (
            <Placeholder height={64} />
          ) : top.length ? (
            top.map((s, i) => <StrategyRow key={s.id} s={s} last={i === top.length - 1} onPress={() => router.push({ pathname: '/market/[id]', params: { id: s.id } })} />)
          ) : (
            <Text variant="meta" style={{ paddingVertical: space.s12 }}>
              {strategies.error ? 'Strategies didn’t load' : 'No strategies listed yet'}
            </Text>
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}

function RoundButton({ icon, label, dot, onPress }: { icon: IconName; label: string; dot?: boolean; onPress: () => void }) {
  return (
    <Press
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
        backgroundColor: colors.surfaceAlt,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={icon} size={18} color={colors.ink} />
      {dot ? (
        <View style={{ position: 'absolute', top: 8, right: 9, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brandLavender }} />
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
        backgroundColor: colors.surfaceAlt,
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

function StrategyRow({ s, last, onPress }: { s: ListedStrategy; last: boolean; onPress: () => void }) {
  const r = s.forward.returnPct;
  return (
    <ListRow
      mark={
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: radius.square,
            backgroundColor: colors.control,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="sparkle" size={18} color={colors.brandLavender} />
        </View>
      }
      title={s.title}
      meta={[KIND_LABEL[s.instrument.kind], daysLive(s.forward.daysLive), s.luck ? VERDICT_LABEL[s.luck.verdict] : null]
        .filter(Boolean)
        .join(' · ')}
      change={{ label: returnPct(r), tone: pnlTone(r, 0.05) }}
      divider={!last}
      onPress={onPress}
    />
  );
}
