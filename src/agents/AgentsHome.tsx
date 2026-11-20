/**
 * The Agents tab, built to the Sanctum app's Earn and Library pages (2026-11-18, PROTOTYPE on mono-proto): XORR is
 * agentic trading, so this tab is the agent and what it copies.
 *
 *   - one brand card for the XORR agent, the mascot spilling out of its corner like Sanctum's, with what the agent is
 *     doing right now and two pills: Chat and Limits. It is the screen's one lavender block;
 *   - your hired agents, each with its 30-day P&L (2026-11-20, Clashy's rows on black with thin dividers);
 *   - what you and your agents copy, with the paper P&L of each copy and the listing's live return;
 *   - strategies to copy, as the Strategy Market's own rows;
 *   - your crews.
 *
 * Every line is read live: the agent's state from chain, its last runs, your subscriptions, the listings and your crews.
 */
import React from 'react';
import { TourTarget } from '@/tour/TourTarget';
import { ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { NotSignedIn } from '@/data/apiError';
import { useCachedAsync } from '@/data/cache';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { usePoll } from '@/data/usePoll';
import { system } from '@/data/system';
import { useChatDrawer } from '@/chat/chatDrawer';
import { crewApi, since } from '@/crew/api';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { Icon, type IconName } from '@/design/Icon';
import { useAgentStatus } from '@/shell/AgentStatus';
import { tradingLine, tradingNow } from '@/state/tradingNow';
import { useNow } from '@/state/useNow';
import { repos } from '@/data';
import { useLogos } from '@/data/useLogos';
import { agentGradient } from '@/design/gradients';
import { strategyMarket } from '@/strategyMarket/api';
import { instrumentSymbol, returnPct } from '@/strategyMarket/format';
import { InstrumentMark, MarketRow } from '@/strategyMarket/parts';
import { AgentOrb, Placeholder, Press, Screen, Text, alpha, colors, divider, money, radius, size, space, signIn } from '@/ui';
import { ListRise } from '@/ui/ListRise';
import { Rise } from '@/ui/Rise';
import { RollingNumber } from '@/ui/RollingNumber';

const AGENT_ART = require('../../assets/art/agent-avatar.png');

export function AgentsHome() {
  const router = useRouter();
  const showChat = useChatDrawer((s) => s.show);
  const status = useAgentStatus();
  const now = useNow();
  const runs = usePoll(() => system.runs(5), 20_000);
  const mine = useCachedAsync('crews:mine', () => crewApi.list('mine'), []);
  const subs = useCachedAsync('strategies:subscriptions', () => strategyMarket.subscriptions('active'), []);
  const listed = useCachedAsync('home:strategies', () => strategyMarket.list({ sort: 'forward_return' }), []);
  const agents = useCachedAsync('agents:roster', () => repos.bot.listAgents(), []);
  useFreshOnReturn(mine);
  useFreshOnReturn(subs);
  useFreshOnReturn(agents);
  const signedOut = mine.error instanceof NotSignedIn;
  const running = status.label === 'Running';
  const line = runs.error ? null : tradingLine(tradingNow(runs.data, { failed: false, now }), null);
  const ink = colors.brandCardInk;
  const copying = subs.data?.subscriptions ?? [];
  const cards = (listed.data?.strategies ?? []).slice(0, 4);
  const crews = mine.data?.crews ?? [];
  const roster = agents.data ?? [];
  const hired = roster.filter((a) => a.hired || a.custom);
  const names = new Map(roster.map((a) => [a.id, a.name]));
  const logos = useLogos([
    ...copying.flatMap((s) => (s.instrument ? [instrumentSymbol(s.instrument.label, s.instrument.kind)] : [])),
    ...cards.map((s) => instrumentSymbol(s.instrument.label, s.instrument.kind)),
  ]);

  return (
    <Screen tabBar testID="agent-screen">
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 140 }}>
        {/* The title row, as Sanctum's pages open: the name of the place and one round button. */}
        <Rise index={0} style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <Text variant="title" style={{ flex: 1 }}>
            Agents
          </Text>
          {/* Inbox (2026-11-19): your conversations and what happened, Instagram's paper-plane spot. */}
          <RoundButton icon="chat" label="Inbox" onPress={() => router.push('/inbox')} />
          <View style={{ width: space.s8 }} />
          <RoundButton icon="plus" label="New agent" onPress={() => router.push('/agent-home')} />
        </Rise>

        {/* The XORR agent's brand card: what it is doing, and the two things you do with it. */}
        <Rise index={1} style={{ marginTop: space.s10 }}>
          <TourTarget id="agent-card">
            <View style={{ borderRadius: 28, backgroundColor: colors.brandCard, padding: space.s20, paddingLeft: 128, minHeight: 176, gap: space.s6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: running ? colors.up : alpha(ink, 0.45) }} />
                <Text variant="label" color={alpha(ink, 0.75)}>
                  {status.label === 'Running' ? 'Trading' : status.label}
                </Text>
              </View>
              <Text variant="section" color={ink}>
                XORR Agent
              </Text>
              <Text variant="meta" color={alpha(ink, 0.75)} numberOfLines={2}>
                {signedOut ? 'Ask it anything about the markets' : (line ?? (running ? 'Watching the markets for you' : 'Not trading right now'))}
              </Text>
              <View style={{ flexDirection: 'row', gap: space.s8, marginTop: space.s8 }}>
                <Press
                  accessibilityRole="button"
                  accessibilityLabel="Chat with your XORR agent"
                  onPress={() => showChat(null)}
                  style={{ height: 36, paddingHorizontal: space.s16, borderRadius: radius.full, backgroundColor: ink, justifyContent: 'center' }}
                >
                  <Text variant="pill" color={colors.brandCard}>
                    Chat
                  </Text>
                </Press>
                <Press
                  accessibilityRole="button"
                  accessibilityLabel="Agent limits and kill switch"
                  onPress={() => router.push('/agent-home')}
                  style={{ height: 36, paddingHorizontal: space.s16, borderRadius: radius.full, backgroundColor: alpha(ink, 0.14), justifyContent: 'center' }}
                >
                  <Text variant="pill" color={ink}>
                    Limits
                  </Text>
                </Press>
              </View>
            </View>
          </TourTarget>
          <Image
            source={AGENT_ART}
            pointerEvents="none"
            style={{ position: 'absolute', left: -14, bottom: -18, width: 134, height: 134 }}
            contentFit="contain"
            accessibilityIgnoresInvertColors
          />
        </Rise>

        {/* Your agents (2026-11-20, Clashy's rows): each hired agent with its 30-day P&L, its page one tap away. */}
        <Rise index={2}>
          <Section title="Your agents" action={{ label: 'All agents', onPress: () => router.push('/bot/roster') }} />
        </Rise>
        {agents.loading && !agents.data ? (
          <Placeholder height={64} />
        ) : agents.error instanceof NotSignedIn ? (
          <Press accessibilityRole="button" accessibilityLabel="Sign in" onPress={signIn} style={{ paddingVertical: space.s8 }}>
            <Text variant="meta">Sign in to hire an agent</Text>
          </Press>
        ) : agents.error ? (
          <Text variant="meta" style={{ paddingVertical: space.s8 }}>
            {'Your agents didn\u2019t load'}
          </Text>
        ) : hired.length ? (
          hired.map((a, i) => (
            <ListRise key={a.id} index={i} from={2}>
              <Row
                mark={<AgentOrb gradient={agentGradient(a.name)} identity={a.name} size={52} face />}
                title={a.name}
                sub={`${a.custom ? 'Made by you' : 'Hired by you'} \u00B7 ${a.trades} trade${a.trades === 1 ? '' : 's'}`}
                value={money(a.pnl30d, { signed: true })}
                valueColor={a.pnl30d > 0 ? colors.up : a.pnl30d < 0 ? colors.down : colors.ink}
                note="30 days"
                last={i === hired.length - 1}
                onPress={() => router.push({ pathname: '/agent/[id]', params: { id: a.id } })}
              />
            </ListRise>
          ))
        ) : (
          <Press accessibilityRole="button" accessibilityLabel="Hire an agent" onPress={() => router.push('/bot/roster')} style={{ paddingVertical: space.s8 }}>
            <Text variant="meta">No agent hired yet</Text>
          </Press>
        )}

        {/* What you and your agents copy. */}
        <Rise index={3}>
          <Section title="Copying" action={{ label: 'My copies', onPress: () => router.push('/market/copies' as never) }} />
        </Rise>
        {subs.loading && !subs.data ? (
          <Placeholder height={64} />
        ) : subs.error && !(subs.error instanceof NotSignedIn) ? (
          <Text variant="meta" style={{ paddingVertical: space.s8 }}>
            {'Your copies didn\u2019t load'}
          </Text>
        ) : copying.length ? (
          copying.map((s, i) => {
            const pnl = s.paperPnlUsdc;
            const fwd = s.strategy?.forward.returnPct ?? null;
            const who = s.agentId ? (names.get(s.agentId) ?? 'An agent') : 'You';
            return (
              <ListRise key={s.id} index={i} from={3}>
                <Row
                  mark={
                    s.instrument ? (
                      <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={44} />
                    ) : (
                      <IconCircle icon="sparkle" />
                    )
                  }
                  title={s.strategyTitle ?? s.strategy?.title ?? 'Strategy'}
                  sub={`${who} \u00B7 ${money(s.budgetUsdc, { decimals: 0 })} in`}
                  value={money(pnl, { signed: true })}
                  valueColor={pnl > 0 ? colors.up : pnl < 0 ? colors.down : colors.ink}
                  note={fwd == null ? undefined : `${returnPct(fwd)} live`}
                  last={i === copying.length - 1}
                  onPress={() => router.push({ pathname: '/market/[id]', params: { id: s.strategyId } })}
                />
              </ListRise>
            );
          })
        ) : (
          <Press accessibilityRole="button" accessibilityLabel="Find a strategy to copy" onPress={() => router.push('/market')} style={{ paddingVertical: space.s8 }}>
            <Text variant="meta">Nothing copied yet</Text>
          </Press>
        )}

        {/* Strategies to copy, as the market's own rows; the guided walkthrough lights the section. */}
        <TourTarget id="agent-strategies">
          <Rise index={4}>
            <Section title="Copy a strategy" action={{ label: 'See all', onPress: () => router.push('/market') }} />
          </Rise>
          {listed.loading && !listed.data ? (
            <Placeholder height={200} />
          ) : cards.length ? (
            cards.map((s, i) => (
              <ListRise key={s.id} index={i} from={4}>
                <MarketRow s={s} logos={logos} last={i === cards.length - 1} onPress={() => router.push({ pathname: '/market/[id]', params: { id: s.id } })} />
              </ListRise>
            ))
          ) : (
            <Text variant="meta" style={{ paddingVertical: space.s8 }}>
              {listed.error ? 'Strategies didn\u2019t load' : 'No strategies listed yet'}
            </Text>
          )}
        </TourTarget>

        {/* Your crews. */}
        <Rise index={5}>
          <Section title="Crews" action={{ label: 'Find a crew', onPress: () => router.push('/crew') }} />
        </Rise>
        {signedOut ? (
          <Press accessibilityRole="button" accessibilityLabel="Sign in" onPress={signIn}>
            <Text variant="meta">Sign in to join a crew</Text>
          </Press>
        ) : mine.loading && !mine.data ? (
          <Placeholder height={64} />
        ) : mine.error ? (
          <Text variant="meta">{'Your crews didn’t load'}</Text>
        ) : crews.length ? (
          crews.map((c, i) => (
            <ListRise key={c.id} index={i} from={5}>
              <Row
                mark={<CrewAvatar name={c.name} size={40} />}
                title={c.name}
                sub={c.lastMessage?.text ? c.lastMessage.text : `${c.memberCount} ${c.memberCount === 1 ? 'member' : 'members'} · ${c.callCount} calls`}
                value={c.lastMessage ? since(c.lastMessage.createdAt) : ''}
                valueColor={colors.ink55}
                last={i === crews.length - 1}
                onPress={() => router.push(`/crew/${c.id}`)}
              />
            </ListRise>
          ))
        ) : (
          <Text variant="meta" style={{ paddingVertical: space.s8 }}>
            No crews yet
          </Text>
        )}
      </ScrollView>
    </Screen>
  );
}

function Section({ title, action }: { title: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: space.s30, marginBottom: space.s8 }}>
      <Text variant="section" style={{ flex: 1 }}>
        {title}
      </Text>
      {action ? (
        <Press accessibilityRole="link" accessibilityLabel={action.label} hitHeight={size.hit} onPress={action.onPress}>
          <Text variant="meta" color={colors.ink}>
            {action.label}
          </Text>
        </Press>
      ) : null}
    </View>
  );
}

function IconCircle({ icon }: { icon: IconName }) {
  return (
    <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.control, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={18} color={colors.brandLavender} />
    </View>
  );
}

function RoundButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      hitHeight={size.hit}
      hitWidth={size.hit}
      onPress={onPress}
      style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.control, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon name={icon} size={18} color={colors.ink} />
    </Press>
  );
}

/** Clashy's row: the mark, the title over its sub-line, the figure on the right with a dim note under it; a thin divider. */
function Row({
  mark,
  title,
  sub,
  value,
  valueColor,
  note,
  rolling = false,
  last = false,
  onPress,
}: {
  mark: React.ReactNode;
  title: string;
  sub: string;
  value: string;
  valueColor: string;
  /** One dim line under the figure: what it measures ("30 days") or a second figure. */
  note?: string;
  /** A figure whose digits roll in, rather than a line of text. */
  rolling?: boolean;
  last?: boolean;
  onPress: () => void;
}) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 68, paddingVertical: space.s10 }, last ? null : divider]}
    >
      {mark}
      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
        <Text variant="rowTitle" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="meta" numberOfLines={1}>
          {sub}
        </Text>
      </View>
      {value ? (
        <View style={{ alignItems: 'flex-end', gap: space.s2, maxWidth: '40%' }}>
          {rolling ? (
            <RollingNumber value={value} variant="rowValue" color={valueColor} figure="market" />
          ) : (
            <Text variant="rowValue" color={valueColor} figure="market" numberOfLines={1}>
              {value}
            </Text>
          )}
          {note ? (
            <Text variant="meta" numberOfLines={1}>
              {note}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Press>
  );
}
