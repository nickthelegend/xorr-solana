/**
 * One agent on the desktop (2026-11-13), at `/agent/<id>`: who it is and its record across the top, what it runs and
 * its latest runs on the left, and on the right its money, its rules and asking it to look now.
 *
 * Every action is the phone's (`src/agents/useAgentActions.ts`): the same hire with the server's sentence when it is
 * refused, the same look through every gate, and money moving through the same `/agent/wallet` screen. Which strategies
 * are its is the mandate written down (`agentStrategiesOf`), so no run is attributed to anyone. It replaces the
 * 2026-10-01 laptop page, which the desktop shell never drew.
 */
import React from 'react';
import { Linking, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { isSolana } from '@/chain';
import { repos } from '@/data';
import { NotSignedIn, errorText } from '@/data/apiError';
import { system, type AgentPolicy, type StrategyRunRow } from '@/data/system';
import type { Agent, Strategy } from '@/data/types';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { agentGradient } from '@/design/gradients';
import { money, quantity, when } from '@/format';
import { useGoBack } from '@/nav/useGoBack';
import { useChatDrawer } from '@/chat/chatDrawer';
import { winRate } from '@/state/derived';
import { labelFigure, setupFor } from '@/strategies/ladder';
import { spendPhrase } from '@/strategies/spend';
import {
  STATE_LABEL,
  agentKinds,
  agentStrategiesOf,
  policyLines,
  useHireAgent,
  useLookNow,
} from '@/agents/useAgentActions';
import { AgentOrb, Placeholder, colors, signIn } from '@/ui';
import { Badge, Btn, Page, PageHead, Panel, SkeletonRows, Table, WEmpty, WError, WText, deltaColor } from '../kit';
import { wcolor, wradius, wspace } from '../theme';

export function WebAgentDetail() {
  const router = useRouter();
  const back = useGoBack('/agent-home');
  const { id } = useLocalSearchParams<{ id: string }>();
  // `listAgents` throws when /agents cannot answer, so a failed read is an error, never an agent with a record of zeros.
  const agents = useAsync(() => repos.bot.listAgents(), []);
  const strategies = useAsync(() => repos.strategies.list(), []);
  const runs = useAsync(() => system.runs(100), []);
  useFreshOnReturn(agents, strategies, runs);
  const agent = (agents.data ?? []).find((a) => a.id === id || a.personaId === id);
  const mine = agentStrategiesOf(agent, strategies.data ?? []);
  const setup = setupFor(agentKinds(agent));
  const { hire, hiring, hireError, justHired } = useHireAgent(agent, agents.reload);

  const backLink = { label: 'XORR Agent', onPress: back };

  if (agents.error instanceof NotSignedIn)
    return (
      <Page maxWidth={720}>
        <PageHead title="Agent" back={backLink} />
        <Panel>
          <WEmpty icon="sparkle" title="Sign in to see this agent" action={{ label: 'Sign in', onPress: signIn }} />
        </Panel>
      </Page>
    );
  if (agents.error)
    return (
      <Page maxWidth={720}>
        <PageHead title="Agent" back={backLink} />
        <Panel>
          <WError error={agents.error} onRetry={agents.reload} />
        </Panel>
      </Page>
    );
  if (!agent)
    return (
      <Page maxWidth={1320}>
        <PageHead title={agents.loading ? 'Agent' : 'Agent not found'} back={backLink} />
        <Panel>
          {agents.loading ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x4 }}>
              <Placeholder width={56} height={56} style={{ borderRadius: 28 }} />
              <View style={{ gap: wspace.x2 }}>
                <Placeholder width={200} height={22} />
                <Placeholder width={280} height={14} />
              </View>
            </View>
          ) : (
            <WEmpty
              icon="sparkle"
              title="No agent of yours has this address"
              body="It may have been removed, or the link is from another account."
              action={{ label: 'Your agents', onPress: () => router.push('/agent-home') }}
            />
          )}
        </Panel>
      </Page>
    );

  const theirs = new Set(mine.map((s) => s.id));
  const itsRuns = (runs.data ?? []).filter((r) => theirs.has(r.strategyId)).slice(0, 12);

  return (
    <Page maxWidth={1320}>
      <PageHead
        title={agent.name}
        sub={agent.role}
        back={backLink}
        right={<Btn icon="sparkle" label={`Ask ${agent.name}`} onPress={() => useChatDrawer.getState().show(agent.name)} />}
      />
      {hireError ? (
        <WText role="small" color={colors.down} accessibilityRole="alert">
          {hireError}
        </WText>
      ) : null}
      <Panel testID="web-agent-detail">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x5 }}>
          {/* What the agent is doing, from this page's own state: the hire is out, or has just answered. */}
          <AgentOrb
            gradient={agentGradient(agent.name)}
            identity={agent.name}
            size={56}
            face
            stage={hiring ? 'executing' : justHired ? 'filled' : undefined}
          />
          <View style={{ gap: wspace.x1, minWidth: 160 }}>
            <View style={{ flexDirection: 'row', gap: wspace.x2 }}>
              <Badge label={agent.hired ? 'Hired' : 'Not hired'} tone={agent.hired ? 'live' : 'neutral'} />
              {agent.custom ? <Badge label="Made by you" tone="brand" /> : null}
            </View>
            <WText role="small" color={colors.ink50}>
              {agent.metric}
            </WText>
          </View>
          <View style={{ flex: 1 }} />
          <Stat label="30 days" value={money(agent.pnl30d)} color={deltaColor(agent.pnl30d)} figure />
          {/* A share of trades: with none there is no rate, and "0%" would read as every trade lost. */}
          <Stat label="Win rate" value={winRate(agent)} />
          <Stat label="Trades" value={String(agent.trades)} />
        </View>
      </Panel>
      <View style={{ flexDirection: 'row', gap: wspace.x5, alignItems: 'flex-start' }}>
        <View style={{ flex: 1.6, minWidth: 0, gap: wspace.x5 }}>
          <StrategiesPanel
            agent={agent}
            mine={mine}
            loading={strategies.loading && !strategies.data}
            error={strategies.error}
            reload={strategies.reload}
            setupRoute={setup?.route}
          />
          <RunsPanel runs={itsRuns} loading={runs.loading && !runs.data} error={runs.error} reload={runs.reload} />
        </View>
        <View style={{ flex: 1, minWidth: 300, gap: wspace.x5 }}>
          {isSolana && (agent.hired || agent.custom) ? (
            <WalletPanel agentId={agent.id} name={agent.name} />
          ) : !isSolana ? (
            <Panel title="Money" bodyStyle={{ gap: wspace.x3 }}>
              <WText role="small" color={colors.ink55}>
                On this network the agent trades from your wallet, inside your daily cap.
              </WText>
              <View style={{ flexDirection: 'row', gap: wspace.x2 }}>
                <Btn label="Deposit" icon="plus" onPress={() => router.push('/deposit')} style={{ flex: 1 }} />
                <Btn label="Send" icon="send" onPress={() => router.push('/send')} style={{ flex: 1 }} />
              </View>
            </Panel>
          ) : null}
          {!agent.hired && !agent.custom ? (
            <Panel title="Not hired yet" bodyStyle={{ gap: wspace.x3 }}>
              <WText role="small" color={colors.ink55}>
                {isSolana
                  ? `Hired, ${agent.name} gets an account of its own that you own and fund, and trades from that alone, inside your daily cap.`
                  : `Hired, ${agent.name} runs its strategies inside your daily cap.`}
              </WText>
              <Btn variant="primary" label={`Hire ${agent.name}`} loading={hiring} onPress={() => void hire()} />
            </Panel>
          ) : null}
          {isSolana && agent.hired && !agent.custom ? <LookPanel agentId={agent.id} name={agent.name} /> : null}
          {agent.hired || agent.custom ? (
            <RulesPanel agentId={agent.id} name={agent.name} policy={(agent.riskLimits ?? {}) as AgentPolicy} />
          ) : null}
        </View>
      </View>
    </Page>
  );
}

function Stat({ label, value, color, figure }: { label: string; value: string; color?: string; figure?: boolean }) {
  return (
    <View style={{ minWidth: 110, alignItems: 'flex-end', gap: 2 }}>
      <WText role="label" color={colors.ink45}>
        {label}
      </WText>
      <WText role="price" color={color ?? colors.ink} figure={figure ? 'own' : undefined} numberOfLines={1}>
        {value}
      </WText>
    </View>
  );
}

function StrategiesPanel({
  agent,
  mine,
  loading,
  error,
  reload,
  setupRoute,
}: {
  agent: Agent;
  mine: Strategy[];
  loading: boolean;
  error: Error | undefined;
  reload: () => void;
  setupRoute: string | undefined;
}) {
  const router = useRouter();
  return (
    <Panel
      title="Strategies it runs"
      right={
        <View style={{ flexDirection: 'row', gap: wspace.x2 }}>
          <Btn size="sm" variant="ghost" label="See all" onPress={() => router.push('/strategies')} />
          {setupRoute ? (
            <Btn size="sm" icon="plus" label="Add strategy" onPress={() => router.push(setupRoute as Href)} />
          ) : null}
        </View>
      }
      flush
    >
      {error && !mine.length ? (
        <WError error={error} onRetry={reload} />
      ) : loading ? (
        <SkeletonRows count={3} />
      ) : (
        <Table
          scroll={false}
          rows={mine}
          rowKey={(s) => s.id}
          rowLabel={(s) => s.label}
          onRowPress={(s) => router.push(`/strategy/${s.id}` as Href)}
          columns={[
            {
              key: 'label',
              label: 'Strategy',
              flex: 2,
              render: (s) => (
                <WText role="bodyStrong" numberOfLines={1} figure={labelFigure(s.kind)}>
                  {s.label}
                </WText>
              ),
            },
            {
              key: 'spend',
              label: 'Spends',
              flex: 1.4,
              // An exit spends nothing: "$0.00 a day" would read as a strategy with no budget.
              render: (s) => (
                <WText role="small" color={colors.ink55} numberOfLines={1}>
                  {`${s.symbol} · ${s.kind === 'exit-rules' ? (isSolana ? 'checked every 30 seconds' : 'checked daily') : spendPhrase(money(s.dailyAllocationUsd), s.cadence)}`}
                </WText>
              ),
            },
            {
              key: 'state',
              label: 'State',
              width: 100,
              align: 'right',
              render: (s) => (
                <WText role="smallStrong" color={s.state === 'live' ? colors.ink : colors.ink40}>
                  {STATE_LABEL[s.state] ?? s.state}
                </WText>
              ),
            },
          ]}
          empty={
            <WEmpty
              compact
              icon="strategies"
              title="Nothing running yet"
              body={setupRoute ? undefined : `No strategy to add for ${agent.name} yet.`}
            />
          }
        />
      )}
    </Panel>
  );
}

function RunsPanel({
  runs,
  loading,
  error,
  reload,
}: {
  runs: StrategyRunRow[];
  loading: boolean;
  error: Error | undefined;
  reload: () => void;
}) {
  const router = useRouter();
  const tone = (s: StrategyRunRow['status']) =>
    s === 'filled' ? colors.up : s === 'failed' ? colors.down : s === 'blocked' ? colors.warn : colors.ink40;
  return (
    <Panel
      title="Its latest runs"
      right={<Btn size="sm" variant="ghost" label="All runs" onPress={() => router.push('/runs')} />}
      flush
    >
      {error ? (
        <WError error={error} onRetry={reload} />
      ) : loading ? (
        <SkeletonRows count={4} />
      ) : (
        <Table
          scroll={false}
          rows={runs}
          rowKey={(r) => r.id}
          rowLabel={(r) => `${r.symbol}, ${r.status}`}
          onRowPress={(r) => router.push({ pathname: '/runs', params: { run: r.id } })}
          columns={[
            {
              key: 'at',
              label: 'When',
              width: 140,
              render: (r) => (
                <WText role="small" color={colors.ink55} numberOfLines={1}>
                  {when(new Date(r.at).getTime())}
                </WText>
              ),
            },
            { key: 'symbol', label: 'Market', width: 90, render: (r) => <WText role="bodyStrong">{r.symbol}</WText> },
            {
              key: 'status',
              label: 'Outcome',
              flex: 1,
              render: (r) => (
                <WText role="smallStrong" color={tone(r.status)} numberOfLines={1}>
                  {r.status.charAt(0).toUpperCase() + r.status.slice(1)}
                </WText>
              ),
            },
            {
              key: 'usd',
              label: 'Size',
              width: 110,
              align: 'right',
              render: (r) => (
                <WText role="num" figure="own" color={r.status === 'filled' ? colors.ink : colors.ink38}>
                  {r.status === 'filled' && r.usd !== null ? money(r.usd) : '—'}
                </WText>
              ),
            },
          ]}
          empty={<WEmpty compact icon="activity" title="None of its strategies has run yet" />}
        />
      )}
    </Panel>
  );
}

/** The agent's own wallet on Solana: what it holds, whether the bot may spend it, and the two ways money moves. */
function WalletPanel({ agentId, name }: { agentId: string; name: string }) {
  const router = useRouter();
  const wallet = useAsync(() => system.agentWallet(agentId), [agentId]);
  useFreshOnReturn(wallet);
  const w = wallet.data;
  const open = (mode: 'fund' | 'withdraw') =>
    router.push(`/agent/wallet?id=${encodeURIComponent(agentId)}&mode=${mode}` as Href);
  return (
    <Panel
      title="Its wallet"
      right={
        w ? (
          <Btn
            size="sm"
            variant="ghost"
            icon="external"
            label={`${w.address.slice(0, 4)}…${w.address.slice(-4)}`}
            onPress={() => void Linking.openURL(w.explorer)}
          />
        ) : undefined
      }
      bodyStyle={{ gap: wspace.x3 }}
      testID="web-agent-wallet"
    >
      {wallet.error ? (
        <WText role="small" color={colors.down}>
          {errorText(wallet.error)}
        </WText>
      ) : !w ? (
        <SkeletonRows count={2} height={32} />
      ) : (
        <>
          <WText role="display" figure="own" style={{ fontSize: 28, lineHeight: 34 }}>
            {money(w.usdc)}
          </WText>
          <WText role="small" color={colors.ink55}>
            {!w.exists || !w.inUse
              ? `Give ${name} money of its own to trade. It stays in your wallet, at its own address.`
              : w.approved
                ? `${name} trades from this alone. The chain stops it at what is here.`
                : 'The bot is not approved on it right now. Fund it, or resume in Safety.'}
          </WText>
        </>
      )}
      <View style={{ flexDirection: 'row', gap: wspace.x2 }}>
        <Btn variant="primary" label="Fund" onPress={() => open('fund')} style={{ flex: 1 }} />
        <Btn label="Withdraw" disabled={!w || !(w.usdc > 0)} onPress={() => open('withdraw')} style={{ flex: 1 }} />
      </View>
    </Panel>
  );
}

/** Ask it to look now: either the fill, with its transaction, or the reason it took nothing. */
function LookPanel({ agentId, name }: { agentId: string; name: string }) {
  const { look, busy, out, error } = useLookNow(agentId);
  return (
    <Panel title="Look now" bodyStyle={{ gap: wspace.x3 }}>
      <WText role="small" color={colors.ink55}>
        {`${name} runs one cycle now, through every check it runs on its own clock.`}
      </WText>
      <Btn label={busy ? `${name} is looking` : `Ask ${name} to look now`} loading={busy} onPress={() => void look()} />
      {out?.executed ? (
        <View
          style={{
            gap: wspace.x1,
            padding: wspace.x3,
            borderRadius: wradius.control,
            borderWidth: 1,
            borderColor: wcolor.border,
            backgroundColor: colors.surfaceAlt,
          }}
        >
          <WText role="bodyStrong" figure="own">{`Bought ${quantity(out.units)} ${out.symbol} for ${money(out.usd)}`}</WText>
          <WText role="small" color={colors.ink55}>
            {out.reason}
          </WText>
          <Btn
            size="sm"
            variant="ghost"
            icon="external"
            label={`${out.venue === 'jupiter-route' ? 'Routed by Jupiter' : 'Filled from the venue vault'} · ${out.signature.slice(0, 6)}…`}
            onPress={() => void Linking.openURL(out.explorer)}
            style={{ alignSelf: 'flex-start' }}
          />
        </View>
      ) : out ? (
        <WText role="small" color={colors.ink55}>
          {out.detail}
        </WText>
      ) : error ? (
        <WText role="small" color={colors.down}>
          {error}
        </WText>
      ) : null}
    </Panel>
  );
}

/** The agent's rules, in words, and the door to change them. */
function RulesPanel({ agentId, name, policy }: { agentId: string; name: string; policy: AgentPolicy }) {
  const router = useRouter();
  const lines = policyLines(policy);
  return (
    <Panel
      title="Its rules"
      right={
        <Btn
          size="sm"
          variant="ghost"
          label="Edit"
          onPress={() => router.push(`/agent/policy?id=${encodeURIComponent(agentId)}` as Href)}
        />
      }
      bodyStyle={{ gap: wspace.x1 }}
    >
      {lines.length ? (
        lines.map((l) => (
          <WText key={l} role="small" color={colors.ink70} figure="own">
            {l}
          </WText>
        ))
      ) : (
        <WText role="small" color={colors.ink55}>
          {`No rules of its own yet, only your daily cap. Set what ${name} may trade, how much, and when.`}
        </WText>
      )}
    </Panel>
  );
}
