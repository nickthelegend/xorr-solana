/**
 * The XORR Agent's own page on the desktop (2026-11-13), at `/agent-home`, `/strategies` and `/limits`: what it is doing
 * now, every strategy it runs with Run now and Pause beside each, today's limit as a bar, and its latest runs, with the
 * ways to add a strategy and the kill switch one click away. On the phone these are three screens; on a desk they are
 * one page, the way an exchange puts the bots, their budget and their fills together.
 *
 * Each panel reads what its phone screen reads (`/runs`, `/agents/last-look`, `/strategies`, `/limits`, the chain's
 * standing), polls on the same clock, and says the same thing when a read fails. Nothing here is a number the server or
 * the chain did not send.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { repos } from '@/data';
import { system, limitsView, type Limits, type StrategyRunRow } from '@/data/system';
import type { PollState } from '@/data/pollState';
import type { Strategy } from '@/data/types';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { usePoll } from '@/data/usePoll';
import { NotSignedIn, errorText } from '@/data/apiError';
import { useNow } from '@/state/useNow';
import { expiryState } from '@/state/derived';
import { tradingLine, tradingNow } from '@/state/tradingNow';
import { useAgentStatus } from '@/shell/AgentStatus';
import { STRATEGY_LADDER } from '@/strategies/ladder';
import { KILL_SWITCH_LINK, PAUSE_IS_NOT_THE_KILL_SWITCH, stateBadge } from '@/strategies/pauseCopy';
import { shownHere } from '@/nav/solanaRoutes';
import { useChatDrawer } from '@/chat/chatDrawer';
import { isSolana } from '@/chain';
import { stamp } from '@/format';
import { AgentMark, colors, money, quantity, signIn } from '@/ui';
import { Badge, Btn, Page, PageHead, Panel, SkeletonRows, Table, WEmpty, WError, WText, type Column } from '../kit';
import { wcolor, wradius, wspace } from '../theme';

export function WebAgentHome({ focus }: { focus?: 'strategies' | 'limits' }) {
  const router = useRouter();
  const status = useAgentStatus();
  const now = useNow();
  const runs = usePoll(() => system.runs(20), 15_000);
  const look = usePoll(() => system.agentLastLook(), 15_000);
  const strategies = useAsync(() => repos.strategies.list(), []);
  const limits = usePoll(() => system.limits(), 15_000);
  useFreshOnReturn(strategies);

  if ([runs.error, strategies.error, limits.error].some((e) => e instanceof NotSignedIn))
    return (
      <Page maxWidth={720}>
        <WEmpty
          icon="sparkle"
          title="An agent that trades inside your limits"
          body="You set the strategy and the daily cap. Pause it, or revoke it on chain, any time."
          action={{ label: 'Sign in', onPress: signIn }}
        />
      </Page>
    );

  const line = tradingLine(
    tradingNow(runs.data, { failed: !!runs.error, now }),
    !look.error && look.data?.looked ? look.data : null,
  );

  return (
    <Page maxWidth={1320}>
      <PageHead
        title={focus === 'strategies' ? 'Strategies' : focus === 'limits' ? 'Today’s limit' : 'XORR Agent'}
        sub="What the agent is doing, the strategies it runs and the limit it trades inside."
        back={focus ? { label: 'XORR Agent', onPress: () => router.replace('/agent-home') } : undefined}
        right={
          <View style={{ flexDirection: 'row', gap: wspace.x2 }}>
            <Btn icon="sparkle" label="Ask the agent" onPress={() => useChatDrawer.getState().show()} />
            <Btn icon="shield" label="Kill switch" onPress={() => router.push('/safety')} />
          </View>
        }
      />
      <View style={{ flexDirection: 'row', gap: wspace.x5, alignItems: 'flex-start' }}>
        <View style={{ flex: 1.7, minWidth: 0, gap: wspace.x5 }}>
          <NowPanel status={status} line={line} runsError={runs.error} lookError={look.error} onRetry={() => {
            void runs.refresh();
            void look.refresh();
          }} />
          <StrategiesPanel
            strategies={strategies.data}
            loading={strategies.loading}
            error={strategies.error}
            reload={strategies.reload}
            highlight={focus === 'strategies'}
          />
          <RunsPanel runs={runs.data} error={runs.error} onRetry={() => void runs.refresh()} />
        </View>
        <View style={{ flex: 1, minWidth: 300, gap: wspace.x5 }}>
          <LimitPanel limits={limits} now={now} highlight={focus === 'limits'} />
          <AddPanel />
        </View>
      </View>
    </Page>
  );
}

/* ------------------------------------------------------------------ now */

function NowPanel({
  status,
  line,
  runsError,
  lookError,
  onRetry,
}: {
  status: ReturnType<typeof useAgentStatus>;
  line: string | undefined;
  runsError: Error | undefined;
  lookError: Error | undefined;
  onRetry: () => void;
}) {
  const [busy, setBusy] = useState<'pause' | 'resume' | 'confirm' | undefined>();
  const [error, setError] = useState<Error>();
  const running = status.label === 'Running';
  const stoppedByYou = status.data?.stopped?.stopped === true;
  const dot = status.label === 'Status unavailable' ? colors.warn : running ? colors.up : colors.ink38;

  async function act(kind: 'pause' | 'resume') {
    setBusy(kind);
    setError(undefined);
    try {
      if (kind === 'pause') await system.stopAgents();
      else await system.resumeAgents();
      await status.refresh();
    } catch (e) {
      setError(e instanceof Error ? e : new Error(kind === 'pause' ? 'Couldn’t pause agent' : 'Couldn’t resume agent'));
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <Panel testID="web-agent-now">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x4 }}>
        <AgentMark size={52} live={running} />
        <View style={{ flex: 1, minWidth: 0, gap: wspace.x1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
            <View
              accessibilityLiveRegion="polite"
              style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }}
            />
            <WText role="h2">{`Agent ${status.label.toLowerCase()}`}</WText>
            {stoppedByYou && status.data?.stopped?.since ? (
              <WText role="small" color={colors.ink45}>
                {`since ${stamp(status.data.stopped.since)}`}
              </WText>
            ) : null}
          </View>
          <WText role="body" color={colors.ink70} accessibilityRole="text">
            {line ?? 'Reading what the agent is doing…'}
          </WText>
        </View>
        {running ? (
          busy === 'confirm' ? (
            <View style={{ flexDirection: 'row', gap: wspace.x2 }}>
              <Btn variant="ghost" label="Cancel" onPress={() => setBusy(undefined)} />
              <Btn variant="primary" label="Pause the agent" onPress={() => void act('pause')} />
            </View>
          ) : (
            <Btn
              label="Pause"
              loading={busy === 'pause'}
              onPress={() => setBusy('confirm')}
              tooltip="Stops the agent loop. Nothing is signed while it is paused."
            />
          )
        ) : stoppedByYou && status.data?.standing === 'live' ? (
          <Btn label="Resume" loading={busy === 'resume'} onPress={() => void act('resume')} />
        ) : null}
      </View>
      {status.error || runsError || lookError || error ? (
        <View style={{ marginTop: wspace.x3, gap: wspace.x1 }}>
          {status.error ? <WError compact error={status.error} onRetry={() => void status.refresh()} /> : null}
          {runsError ? <WError compact error={runsError} onRetry={onRetry} /> : null}
          {lookError ? <WError compact error={lookError} onRetry={onRetry} /> : null}
          {error ? <WError compact error={error} /> : null}
        </View>
      ) : null}
      <WText role="micro" color={colors.ink45} style={{ marginTop: wspace.x3 }}>
        Pause stops the agent loop. The kill switch revokes its trading permission on chain, with your wallet; open
        positions are left as they are.
      </WText>
    </Panel>
  );
}

/* ------------------------------------------------------------------ strategies */

function StrategiesPanel({
  strategies,
  loading,
  error,
  reload,
  highlight,
}: {
  strategies: Strategy[] | undefined;
  loading: boolean;
  error: Error | undefined;
  reload: () => void;
  highlight: boolean;
}) {
  const router = useRouter();
  const all = strategies ?? [];
  const shown = [
    ...all.filter((s) => s.state === 'live' || s.state === 'watch'),
    ...all.filter((s) => s.state === 'paused'),
  ];
  const live = all.filter((s) => s.state === 'live' || s.state === 'watch').length;
  const cols: Column<Strategy>[] = [
    {
      key: 'name',
      label: 'Strategy',
      flex: 2,
      render: (s) => (
        <View style={{ minWidth: 0 }}>
          <WText role="bodyStrong" numberOfLines={1}>
            {s.label}
          </WText>
          <WText role="micro" color={colors.ink45} numberOfLines={1}>
            {s.symbol}
          </WText>
        </View>
      ),
    },
    {
      key: 'state',
      label: 'State',
      width: 150,
      render: (s) => (
        <Badge label={stateBadge(s.state, s.pausedFrom)} tone={s.state === 'live' ? 'live' : 'neutral'} />
      ),
    },
    {
      key: 'next',
      label: 'Next run',
      width: 150,
      render: (s) => (
        <WText role="small" color={colors.ink65}>
          {isSolana && s.kind === 'exit-rules'
            ? 'Checked every 30 s'
            : s.nextRunAt
              ? new Date(s.nextRunAt).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
              : '—'}
        </WText>
      ),
    },
    {
      key: 'budget',
      label: 'Per day',
      width: 90,
      align: 'right',
      sort: (a, b) => a.dailyAllocationUsd - b.dailyAllocationUsd,
      render: (s) =>
        isSolana && s.kind === 'exit-rules' ? (
          <WText role="num" color={colors.ink45}>
            —
          </WText>
        ) : (
          <WText role="num" figure="own">
            {money(s.dailyAllocationUsd, { decimals: 0 })}
          </WText>
        ),
    },
    { key: 'act', label: '', width: 190, align: 'right', render: (s) => <StrategyActions s={s} onChanged={reload} /> },
  ];
  return (
    <Panel
      title={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
          <WText role="h2">Strategies</WText>
          {strategies ? <Badge label={`${live} running`} tone={live ? 'live' : 'neutral'} /> : null}
        </View>
      }
      flush
      style={highlight ? { borderColor: wcolor.focus } : undefined}
      testID="web-agent-strategies"
    >
      {loading && !strategies ? (
        <SkeletonRows count={3} />
      ) : error ? (
        <WError error={error} onRetry={reload} />
      ) : shown.length === 0 ? (
        <WEmpty
          icon="strategies"
          title="No strategy yet"
          body="The agent only trades through a strategy you set. A recurring buy is the simplest place to start."
          action={
            shownHere('/strategy/dca')
              ? { label: 'Set up a recurring buy', onPress: () => router.push('/strategy/dca' as Href) }
              : undefined
          }
        />
      ) : (
        <>
          <Table columns={cols} rows={shown} rowKey={(s) => s.id} scroll={false} rowHeight={56} />
          <View style={{ padding: wspace.x4, flexDirection: 'row', gap: wspace.x3, alignItems: 'center' }}>
            <WText role="micro" color={colors.ink45} style={{ flex: 1 }}>
              {PAUSE_IS_NOT_THE_KILL_SWITCH}
            </WText>
            <Btn size="sm" variant="ghost" label={KILL_SWITCH_LINK} onPress={() => router.push('/safety')} />
          </View>
        </>
      )}
    </Panel>
  );
}

function StrategyActions({ s, onChanged }: { s: Strategy; onChanged: () => void }) {
  const [busy, setBusy] = useState<'run' | 'pause'>();
  const [note, setNote] = useState<string>();
  const isPaused = s.state === 'paused';
  async function act(kind: 'run' | 'pause') {
    setBusy(kind);
    setNote(undefined);
    try {
      if (kind === 'pause') {
        // `resume()` puts it back into the state it was paused from, which the executor stored.
        if (isPaused) await repos.strategies.resume(s.id);
        else await repos.strategies.pause(s.id);
      } else {
        const r = await repos.strategies.runNow(s.id);
        const skipped =
          r.reason === 'already_ran_this_period'
            ? 'Already ran this period.'
            : r.reason === 'awaiting_approval'
              ? 'Waiting for your approval.'
              : 'Checked, nothing to do.';
        setNote(
          r.status === 'filled'
            ? r.units != null && r.price != null
              ? `Filled ${quantity(r.units)} at ${money(r.price)}`
              : 'Filled.'
            : r.status === 'skipped'
              ? skipped
              : (r.detail ?? r.reason ?? r.status),
        );
      }
      onChanged();
    } catch (e) {
      setNote(errorText(e));
    } finally {
      setBusy(undefined);
    }
  }
  return (
    <View style={{ alignItems: 'flex-end', gap: 2 }}>
      <View style={{ flexDirection: 'row', gap: wspace.x1 + 2 }}>
        <Btn
          size="sm"
          label={busy === 'run' ? 'Running…' : 'Run now'}
          disabled={busy !== undefined || isPaused}
          onPress={() => void act('run')}
        />
        <Btn
          size="sm"
          variant="ghost"
          label={busy === 'pause' ? '…' : isPaused ? 'Resume' : 'Pause'}
          disabled={busy !== undefined}
          onPress={() => void act('pause')}
        />
      </View>
      {note ? (
        <WText role="micro" color={colors.ink55} numberOfLines={1}>
          {note}
        </WText>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ runs */

const RUN_TONE: Record<StrategyRunRow['status'], 'up' | 'down' | 'neutral' | 'warn'> = {
  filled: 'up',
  failed: 'down',
  blocked: 'warn',
  skipped: 'neutral',
  pending: 'neutral',
};

function RunsPanel({ runs, error, onRetry }: { runs: StrategyRunRow[] | undefined; error?: Error; onRetry: () => void }) {
  const cols: Column<StrategyRunRow>[] = [
    {
      key: 'at',
      label: 'When',
      width: 130,
      render: (r) => (
        <WText role="small" color={colors.ink65}>
          {stamp(Date.parse(r.at))}
        </WText>
      ),
    },
    {
      key: 'what',
      label: 'Strategy',
      flex: 2,
      render: (r) => (
        <View style={{ minWidth: 0 }}>
          <WText role="bodyStrong" numberOfLines={1}>
            {`${r.side ? `${r.side === 'buy' ? 'Buy' : 'Sell'} ` : ''}${r.symbol}`}
          </WText>
          <WText role="micro" color={colors.ink45} numberOfLines={1}>
            {r.error ?? r.label}
          </WText>
        </View>
      ),
    },
    {
      key: 'status',
      label: 'Result',
      width: 100,
      render: (r) => <Badge label={r.status[0]!.toUpperCase() + r.status.slice(1)} tone={RUN_TONE[r.status]} />,
    },
    {
      key: 'usd',
      label: 'Amount',
      width: 110,
      align: 'right',
      render: (r) => (
        <WText role="num" figure="own" color={r.status === 'filled' ? colors.ink : colors.ink45}>
          {r.status === 'filled' && r.usd !== null ? money(r.usd) : '—'}
        </WText>
      ),
    },
  ];
  return (
    <Panel title="Latest runs" flush testID="web-agent-runs">
      {error && !runs ? (
        <WError error={error} onRetry={onRetry} />
      ) : !runs ? (
        <SkeletonRows count={4} />
      ) : (
        <Table
          columns={cols}
          rows={runs}
          rowKey={(r) => r.id}
          scroll={false}
          rowHeight={52}
          empty={
            <WEmpty
              compact
              icon="activity"
              title="No runs yet"
              body="Each time a strategy runs, filled, skipped or refused, it is listed here."
            />
          }
        />
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ limit */

function LimitPanel({
  limits,
  now,
  highlight,
}: {
  limits: PollState<Limits> & { refresh: () => Promise<void> };
  now: number;
  highlight: boolean;
}) {
  const router = useRouter();
  const data = limits.data;
  const expired = expiryState(data?.expiresAt) === 'expired';
  const view = data ? limitsView(data, expired) : undefined;
  const off = !!data && (data.granted === false || data.revoked || expired);
  return (
    <Panel
      title="Today’s limit"
      right={
        <WText role="micro" color={colors.ink45}>
          Resets at midnight UTC
        </WText>
      }
      style={highlight ? { borderColor: wcolor.focus } : undefined}
      testID="web-agent-limit"
    >
      {limits.error && !data ? (
        <WError error={limits.error} onRetry={() => void limits.refresh()} />
      ) : !data || !view ? (
        <SkeletonRows count={2} height={40} />
      ) : (
        <View style={{ gap: wspace.x3 }}>
          <View style={{ gap: 2 }}>
            <WText role="label" color={colors.ink45}>
              Remaining today
            </WText>
            <WText role="display" color={off ? colors.ink40 : colors.ink} figure="own" style={{ fontSize: 28, lineHeight: 34 }}>
              {data.granted === false
                ? 'Nothing granted yet'
                : data.revoked
                  ? 'Permission is off'
                  : expired
                    ? 'Permission has ended'
                    : money(view.left)}
            </WText>
          </View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.control, overflow: 'hidden' }}>
            <View
              style={{
                width: `${view.fraction * 100}%`,
                height: '100%',
                borderRadius: 4,
                backgroundColor: view.fraction >= 1 ? colors.down : colors.ink,
              }}
            />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <WText role="small" color={colors.ink55} figure="own">
              {view.agree ? `${money(view.spent)} spent` : ''}
            </WText>
            <WText role="small" color={colors.ink55} figure="own">
              {`${money(data.dailyCapUsd)} cap`}
            </WText>
          </View>
          {view.agree ? null : (
            <WText role="small" color={colors.warn}>
              Our count and the contract’s differ. The stricter one applies.
            </WText>
          )}
          {limits.error ? (
            <WText role="micro" color={colors.warn}>
              Couldn’t refresh; showing the last answer.
            </WText>
          ) : null}
          {off ? (
            <Btn
              label={data.granted === false ? 'Grant a permission' : 'Review in Safety'}
              onPress={() => router.push(data.granted === false ? '/delegate' : '/safety')}
            />
          ) : (
            <WText role="micro" color={colors.ink45}>
              {`Permission live${data.expiresAt ? ` until ${new Date(data.expiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}. The contract and the server both enforce the cap; the stricter applies.`}
            </WText>
          )}
          <WText role="micro" color={colors.ink38}>
            {`Checked ${stamp(now)}`}
          </WText>
        </View>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ add */

function AddPanel() {
  const router = useRouter();
  // A route inside a group, `/(onboarding)/proposal`, is the path `/proposal` the build may hide.
  const rungs = STRATEGY_LADDER.filter((r) => !r.available || shownHere(r.route.replace(/\/\([^)]+\)/g, '')));
  return (
    <Panel title="Add a strategy" bodyStyle={{ gap: wspace.x2 }}>
      {rungs.map((r) => (
        <View
          key={r.kind}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: wspace.x3,
            padding: wspace.x3,
            borderRadius: wradius.control,
            borderWidth: 1,
            borderColor: wcolor.border,
          }}
        >
          <View
            style={{
              width: 24,
              height: 24,
              borderRadius: 12,
              backgroundColor: colors.surfaceAlt,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <WText role="micro" color={colors.ink55}>
              {r.tier}
            </WText>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <WText role="bodyStrong" numberOfLines={1}>
              {r.label}
            </WText>
            <WText role="micro" color={colors.ink45}>
              {r.what}
            </WText>
          </View>
          {r.available ? (
            <Btn size="sm" label="Set up" onPress={() => router.push(r.route as Href)} accessibilityLabel={r.cta} />
          ) : (
            <Badge label="Later" />
          )}
        </View>
      ))}
    </Panel>
  );
}
