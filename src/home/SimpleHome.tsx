/**
 * Home, simple (2026-11-18, PROTOTYPE on mono-proto): the founder's pick, Clashy v14's dark colours and components in
 * the Sanctum app's simple structure. The wallet's avatar with search and inbox, one balance card (net worth, today's
 * move, the agent's state and four round actions), the holdings as plain rows, and the strategies the agent can copy,
 * proven on chain. Nothing else: the market lists and the feature cards live on the Markets tab and in the "+" sheet.
 */
import React, { useEffect } from 'react';
import { AccessibilityInfo, ScrollView, View } from 'react-native';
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
  colors,
  money,
  percent,
  pnlTone,
  radius,
  size,
  space,
} from '@/ui';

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
        {/* The top row: the avatar opens the wallet; search and the inbox as round icon buttons (Clashy v14). */}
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
          <RoundButton icon="search" label="Search" onPress={() => router.push('/find')} />
          <RoundButton
            icon="bell"
            label={unread ? `Inbox, ${unread} new` : 'Inbox'}
            dot={!!unread}
            onPress={() => router.push('/inbox')}
          />
        </View>

        {/*
          Sanctum's one balance card in v14's finish: the card surface, the one big number at 40, today's move in green
          or red, the agent's state, and v14's round actions inside it. No art in the card (v14 rule 3).
        */}
        <View style={{ borderRadius: radius.note, backgroundColor: colors.surfaceAlt, padding: space.s16, gap: space.s4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text variant="meta" style={{ flex: 1 }}>
              Net worth
            </Text>
            <Press
              accessibilityRole="button"
              accessibilityLabel="Open your agent"
              onPress={() => router.push('/agent-home')}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.s6,
                height: 28,
                paddingHorizontal: space.s10,
                borderRadius: radius.full,
                backgroundColor: colors.control,
              }}
            >
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: running ? colors.up : colors.ink38 }} />
              <Text variant="label" color={colors.ink}>
                {running ? 'Agent trading' : agent.label === 'Checking' ? 'Checking agent' : 'Agent paused'}
              </Text>
            </Press>
          </View>
          <Press
            testID="home-balance"
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show balance' : 'Hide balance'}
            style={{ alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center' }}
            onPress={() => {
              selectionTick();
              toggle();
              AccessibilityInfo.announceForAccessibility(hidden ? 'Balance shown' : 'Balance hidden');
            }}
          >
            {balance.loading ? (
              <Placeholder height={space.s44} width={180} />
            ) : (
              <SplitFigure variant="displayL">{total !== null ? money(total) : '\u2014'}</SplitFigure>
            )}
          </Press>
          <Text
            variant="meta"
            color={change === null || hidden ? colors.ink55 : change > 0 ? colors.up : change < 0 ? colors.down : colors.ink55}
          >
            {hidden
              ? 'Balance hidden'
              : change !== null
                ? `${money(change, { signed: true })}${changePct !== null ? ` (${percent(changePct)})` : ''} today`
                : balance.error
                  ? 'Balance didn\u2019t load'
                  : 'Your money, on Solana'}
          </Text>
          <View style={{ flexDirection: 'row', gap: space.s4, marginTop: space.s14 }}>
            <RoundAction icon="plus" label="Add" primary onPress={() => router.push('/deposit')} />
            <RoundAction icon="send" label="Send" onPress={() => router.push('/send')} />
            <RoundAction icon="swap" label="Trade" onPress={() => router.push('/trade')} />
            <RoundAction icon="sparkle" label="Agent" onPress={() => router.push('/agent-home')} />
          </View>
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
        backgroundColor: colors.control,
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

/** Clashy v14's round action: a 52pt circle with its icon, the label under it; the primary one is lavender. */
function RoundAction({ icon, label, primary, onPress }: { icon: IconName; label: string; primary?: boolean; onPress: () => void }) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ flex: 1, alignItems: 'center', gap: space.s6 }}
    >
      <View
        style={{
          width: 52,
          height: 52,
          borderRadius: 26,
          backgroundColor: primary ? colors.accent : colors.control,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} size={20} color={primary ? colors.accentInk : colors.ink} />
      </View>
      <Text variant="label" color={colors.ink} numberOfLines={1}>
        {label}
      </Text>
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
            width: 44,
            height: 44,
            borderRadius: 22,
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
