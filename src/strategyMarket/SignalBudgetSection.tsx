/**
 * An agent's signal budget (2026-11-18): how much a month it may spend hiring Strategy Market listings, what a listing
 * must show to be hired (deflated Sharpe, drawdown, kinds) and the limits every hired signal is checked against. Below
 * it, what the agent hired and why, in its own activity lines (`hire.ts` writes one for every subscribe and drop).
 *
 * `GET /agents/:id/signal-budget` answers 404 until a budget is set, which reads here as "not set", not as a failure.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { repos } from '@/data';
import { ApiError, apiReason } from '@/data/apiError';
import { useAsync } from '@/data/useAsync';
import { when } from '@/format';
import {
  Button,
  InlineError,
  Pill,
  Placeholder,
  Press,
  Sheet,
  SwitchRow,
  Text,
  colors,
  divider,
  money,
  radius,
  size,
  space,
} from '@/ui';
import { strategyMarket, type InstrumentKind, type SignalBudget, type SignalBudgetInput } from './api';
import { KIND_LABEL, plainPct, ratio, typedPositive } from './format';
import { AmountField } from './Field';
import { Fact, SectionTitle } from './parts';

const DSR_STEPS = [0.5, 0.8, 0.95] as const;
const DRAWDOWN_STEPS = [10, 15, 25, 40] as const;
const MAX_SUBS = [1, 2, 3, 5] as const;
const KINDS: InstrumentKind[] = ['xstock', 'perp', 'sol'];
const LEVERAGE_CAPS = [1, 2, 3, 5] as const;
const HIRE_LINE = /^(Subscribed to|Unsubscribed from|Set a signal budget|Paused its signal budget)/;

async function readBudget(agentId: string): Promise<SignalBudget | null> {
  try {
    return await strategyMarket.signalBudget(agentId);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

export function SignalBudgetSection({ agentId, agentName, hired }: { agentId: string; agentName: string; hired: boolean }) {
  const router = useRouter();
  const budget = useAsync(() => (hired ? readBudget(agentId) : Promise.resolve(null)), [agentId, hired]);
  const activity = useAsync(() => (hired ? repos.activity.list() : Promise.resolve([])), [agentId, hired]);
  const listings = useAsync(() => strategyMarket.list({ sort: 'deflated_sharpe' }), []);
  const [editing, setEditing] = useState(false);
  const b = budget.data;
  const titles = new Map((listings.data?.strategies ?? []).map((s) => [s.id, s.title]));
  const lines = (activity.data ?? []).filter((a) => a.agent === agentName && HIRE_LINE.test(a.action)).slice(0, 5);

  return (
    <View style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.panelLg, padding: space.s16, gap: space.s10 }}>
      <SectionTitle
        right={
          hired && b !== undefined ? (
            <Press accessibilityRole="button" accessibilityLabel="Set the signal budget" hitHeight={size.hit} onPress={() => setEditing(true)}>
              <Text variant="control" color={colors.accent}>
                {b ? 'Edit' : 'Set'}
              </Text>
            </Press>
          ) : undefined
        }
      >
        Signal budget
      </SectionTitle>
      {!hired ? (
        <Text variant="body" color={colors.ink55}>
          Once hired, {agentName} can hire strategies from the Strategy Market within a monthly budget you set.
        </Text>
      ) : budget.error && !b ? (
        <InlineError error={budget.error} onRetry={budget.reload} label="The signal budget" />
      ) : b === undefined ? (
        <Placeholder height={88} />
      ) : b === null ? (
        <View style={{ gap: space.s12 }}>
          <Text variant="body" color={colors.ink55}>
            Let {agentName} hire strategies with a proven record from the Strategy Market: a monthly budget, what a listing
            must show to be hired, and the limits each signal is checked against.
          </Text>
          <Button label="Set a signal budget" variant="secondary" onPress={() => setEditing(true)} />
        </View>
      ) : (
        <View style={{ gap: space.s12 }}>
          <View>
            <Fact label="Status" value={b.enabled ? 'Hiring' : 'Paused'} />
            <Fact label="Each month, up to" value={money(b.monthlyUsdc)} />
            <Fact label="Per strategy" value={`${money(b.perStrategyUsdc)} · at most ${b.maxSubscriptions}`} />
            <Fact
              label="Hires when"
              value={`DSR ≥ ${ratio(b.criteria.minDeflatedSharpe)} · DD ≤ ${plainPct(b.criteria.maxDrawdown, 0)}`}
            />
            <Fact label="Trades" value={b.criteria.kinds.map((k) => KIND_LABEL[k]).join(', ')} />
            <Fact label="Signals" value={b.autoExecute ? 'Run in its limits' : 'Ask you first'} last />
          </View>
          <Text variant="eyebrowSm" color={colors.ink45}>
            Hired now
          </Text>
          {b.subscriptions.length === 0 ? (
            <Text variant="secondary" color={colors.ink55}>
              Nothing yet. No listing meets these criteria{b.lastSweptAt ? ` as of ${when(Date.parse(b.lastSweptAt))}` : ''}.
            </Text>
          ) : (
            b.subscriptions.map((s, i) => (
              <Press
                key={s.id}
                accessibilityRole="button"
                accessibilityLabel={`Open ${titles.get(s.strategyId) ?? 'this strategy'}`}
                onPress={() => router.push(`/market/${s.strategyId}`)}
                style={[{ paddingVertical: space.s10 }, i === b.subscriptions.length - 1 ? null : divider]}
              >
                <Text variant="rowPrimary" numberOfLines={1}>
                  {titles.get(s.strategyId) ?? s.strategyId}
                </Text>
                <Text variant="secondarySm" color={colors.ink55} figure="own">
                  {money(s.budgetUsdc)} budget · {s.autoExecute ? 'runs in its limits' : 'asks you first'}
                </Text>
              </Press>
            ))
          )}
          {lines.length > 0 ? (
            <View style={{ gap: space.s8 }}>
              <Text variant="eyebrowSm" color={colors.ink45}>
                Why
              </Text>
              {lines.map((l) => (
                <View key={l.id} style={{ gap: space.s2 }}>
                  <Text variant="secondary" color={colors.ink}>
                    {l.action}
                  </Text>
                  <Text variant="secondarySm" color={colors.ink55}>
                    {l.detail}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      )}
      {editing ? (
        <BudgetSheet
          agentId={agentId}
          agentName={agentName}
          current={b ?? null}
          onClose={() => setEditing(false)}
          onSaved={() => {
            budget.reload();
            activity.reload();
          }}
        />
      ) : null}
    </View>
  );
}

function BudgetSheet({
  agentId,
  agentName,
  current,
  onClose,
  onSaved,
}: {
  agentId: string;
  agentName: string;
  current: SignalBudget | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [enabled, setEnabled] = useState(current?.enabled ?? true);
  const [monthly, setMonthly] = useState(current ? String(current.monthlyUsdc) : '');
  const [perStrategy, setPerStrategy] = useState(current ? String(current.perStrategyUsdc) : '');
  const [maxSubs, setMaxSubs] = useState<number>(current?.maxSubscriptions ?? 3);
  const [minDsr, setMinDsr] = useState<number>(current?.criteria.minDeflatedSharpe ?? 0.95);
  const [maxDd, setMaxDd] = useState<number>(current?.criteria.maxDrawdown ?? 25);
  const [kinds, setKinds] = useState<InstrumentKind[]>(current?.criteria.kinds ?? KINDS);
  const [auto, setAuto] = useState(current?.autoExecute ?? false);
  const [perTrade, setPerTrade] = useState(current?.limits.maxUsdcPerTrade ? String(current.limits.maxUsdcPerTrade) : '');
  const [lossStop, setLossStop] = useState(current?.limits.dailyLossStopUsdc ? String(current.limits.dailyLossStopUsdc) : '');
  const [maxLev, setMaxLev] = useState<number | undefined>(current?.limits.maxLeverage);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<string>();

  const monthlyUsdc = monthly.trim() === '0' ? 0 : typedPositive(monthly);
  const perStrategyUsdc = typedPositive(perStrategy);
  const ready = monthlyUsdc !== undefined && perStrategyUsdc !== undefined && kinds.length > 0;

  async function save() {
    if (!ready) return;
    setBusy(true);
    setError(undefined);
    const body: SignalBudgetInput = {
      enabled,
      monthlyUsdc: monthlyUsdc!,
      perStrategyUsdc: perStrategyUsdc!,
      maxSubscriptions: maxSubs,
      autoExecute: auto,
      criteria: { minDeflatedSharpe: minDsr, maxDrawdown: maxDd, kinds, minDaysLive: current?.criteria.minDaysLive ?? 0 },
      limits: {
        ...(typedPositive(perTrade) ? { maxUsdcPerTrade: typedPositive(perTrade) } : {}),
        ...(typedPositive(lossStop) ? { dailyLossStopUsdc: typedPositive(lossStop) } : {}),
        ...(maxLev ? { maxLeverage: maxLev } : {}),
      },
    };
    try {
      const res = await strategyMarket.setSignalBudget(agentId, body);
      const swept = res.swept as { subscribed?: number; unsubscribed?: number } | null;
      setResult(
        !enabled
          ? `${agentName} will not hire new strategies.`
          : swept
            ? `Saved. ${agentName} looked at the market now: hired ${swept.subscribed ?? 0}, dropped ${swept.unsubscribed ?? 0}.`
            : 'Saved.',
      );
      onSaved();
    } catch (e) {
      setError(apiReason(e) ?? (e instanceof Error ? e.message : 'The executor did not save this budget.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      title="Signal budget"
      subtitle={agentName}
      onClose={onClose}
      footer={
        result ? (
          <View style={{ gap: space.s10 }}>
            <Text variant="body">{result}</Text>
            <Button label="Done" onPress={onClose} />
          </View>
        ) : (
          <View style={{ gap: space.s10 }}>
            {error ? (
              <Text variant="secondarySm" color={colors.warn}>
                {error}
              </Text>
            ) : null}
            <Button label={ready ? 'Save budget' : 'Set both amounts'} disabled={!ready} loading={busy} onPress={save} />
          </View>
        )
      }
    >
      <View style={{ gap: space.s18 }}>
        <SwitchRow
          label="Hire strategies"
          caption={(on) => (on ? `${agentName} looks for listings that meet these criteria.` : 'Paused: it hires nothing new.')}
          on={enabled}
          onChange={setEnabled}
        />
        <AmountField label="Each month, up to" value={monthly} onChange={setMonthly} placeholder="50" caption="Monthly fees it may commit. Profit-share listings cost nothing up front." />
        <AmountField label="Budget per strategy" value={perStrategy} onChange={setPerStrategy} placeholder="200" caption="What each hired strategy's signals are sized from." />
        <ChipRow label="At most" values={MAX_SUBS} value={maxSubs} format={(n) => `${n}`} onChange={setMaxSubs} />
        <ChipRow label="Deflated Sharpe at least" values={DSR_STEPS} value={minDsr} format={(n) => ratio(n)} onChange={setMinDsr} />
        <ChipRow label="Drawdown at most" values={DRAWDOWN_STEPS} value={maxDd} format={(n) => `${n}%`} onChange={setMaxDd} />
        <View style={{ gap: space.s8 }}>
          <Text variant="secondary" color={colors.ink55}>
            Kinds it may hire
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s6 }}>
            {KINDS.map((k) => (
              <Pill
                key={k}
                label={KIND_LABEL[k]}
                selected={kinds.includes(k)}
                onPress={() => setKinds((ks) => (ks.includes(k) ? ks.filter((x) => x !== k) : [...ks, k]))}
              />
            ))}
          </View>
        </View>
        <SwitchRow
          label="Run signals in its limits"
          caption={(on) =>
            on
              ? 'Spot signals run inside the permission and daily cap you granted; perps and refusals still ask you.'
              : 'Every signal waits for your approval.'
          }
          on={auto}
          onChange={setAuto}
        />
        <AmountField label="Max per trade" value={perTrade} onChange={setPerTrade} placeholder="No cap" />
        <AmountField label="Daily loss stop" value={lossStop} onChange={setLossStop} placeholder="None" />
        <View style={{ gap: space.s8 }}>
          <Text variant="secondary" color={colors.ink55}>
            Max leverage
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s6 }}>
            <Pill label="Any" selected={maxLev === undefined} onPress={() => setMaxLev(undefined)} />
            {LEVERAGE_CAPS.map((l) => (
              <Pill key={l} label={`${l}x`} selected={maxLev === l} onPress={() => setMaxLev(l)} />
            ))}
          </View>
        </View>
      </View>
    </Sheet>
  );
}

function ChipRow<T extends number>({
  label,
  values,
  value,
  format,
  onChange,
}: {
  label: string;
  values: readonly T[];
  value: number;
  format: (n: T) => string;
  onChange: (n: T) => void;
}) {
  return (
    <View style={{ gap: space.s8 }}>
      <Text variant="secondary" color={colors.ink55}>
        {label}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s6 }}>
        {values.map((v) => (
          <Pill key={v} label={format(v)} selected={value === v} onPress={() => onChange(v)} />
        ))}
      </View>
    </View>
  );
}
