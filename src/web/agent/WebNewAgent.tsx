/**
 * New agent on the desktop (2026-11-13): the agent and what it runs on one page. On the phone the strategies are picked
 * on a second screen; on a desk the picker sits beside the form, the way a bot builder puts the bot and its rules side by
 * side.
 *
 * The phone's form and `make()` (`useNewAgent`), and the phone picker's list, filters and order: every strategy the
 * executor can run here, each with what it did over the last 90 days of real prices where there is history to replay,
 * sorted only once every replay is in so nothing moves under the pointer. Nothing here is a promise, and it says so.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { Icon } from '@/design/Icon';
import { agentGradient } from '@/design/gradients';
import { useGoBack } from '@/nav/useGoBack';
import { isSolana } from '@/chain';
import { CHAT_AGENTS } from '@/chat/agents';
import { NAME_MAX, ROLE_MAX, useNewAgent } from '@/agents/useNewAgent';
import { ReplayLine } from '@/strategies/ReplayLine';
import {
  isWorking,
  scoreOf,
  useAgentStrategies,
  type Marks,
  type Replay,
  type StrategyGroup,
  type StrategyTemplate,
} from '@/strategies/agentStrategies';
import { AgentOrb, colors, signIn } from '@/ui';
import { Badge, Btn, Hoverable, Page, PageHead, Panel, SkeletonRows, TabStrip, WEmpty, WError, WText } from '../kit';
import { WChoice, WField, WInput } from '../Dialog';
import { wcolor, wradius, wspace } from '../theme';

type Filter = 'all' | 'working' | StrategyGroup;
const FILTERS: readonly { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'working', label: 'Working' },
  { value: 'buys', label: 'Buys' },
  { value: 'trading', label: 'Trading' },
  { value: 'protect', label: 'Protect' },
  { value: 'cash', label: 'Cash' },
];

export function WebNewAgent() {
  const back = useGoBack('/agent-home');
  const a = useNewAgent();

  const head = (
    <PageHead
      title="New agent"
      sub="An agent of your own: what it is for, how it speaks, what it runs and what it may spend."
      back={{ label: 'XORR Agent', onPress: back }}
    />
  );

  if (a.signedOut)
    return (
      <Page maxWidth={720}>
        {head}
        <Panel>
          <WEmpty icon="sparkle" title="Sign in to make an agent" action={{ label: 'Sign in', onPress: signIn }} />
        </Panel>
      </Page>
    );

  const n = a.picked.length;
  const word = n === 1 ? 'strategy' : 'strategies';

  return (
    <Page maxWidth={1320}>
      {head}
      <View style={{ flexDirection: 'row', gap: wspace.x5, alignItems: 'flex-start' }}>
        <View style={{ flex: 1, minWidth: 360, gap: wspace.x5 }}>
          <Panel title="The agent" bodyStyle={{ gap: wspace.x4 }} testID="web-new-agent">
            {/* The agent as it will look: its face and colour come from its name, as it is typed. */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x3 }}>
              <AgentOrb
                gradient={agentGradient(a.shownName || 'New agent')}
                identity={a.shownName || 'New agent'}
                size={56}
                face
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <WText role="title" numberOfLines={1} color={a.shownName ? colors.ink : colors.ink40}>
                  {a.shownName || 'Your agent'}
                </WText>
                <WText role="small" color={colors.ink50} numberOfLines={1}>
                  {a.role.trim() || 'What it does, in your words'}
                </WText>
              </View>
            </View>
            <WField label="Name">
              <WInput
                value={a.name}
                onChangeText={a.setName}
                placeholder="Dip Buyer"
                maxLength={NAME_MAX}
                autoCapitalize="words"
                autoCorrect={false}
                editable={!a.made}
                accessibilityLabel="Name"
              />
            </WField>
            <WField label="What it does">
              <WInput
                value={a.role}
                onChangeText={a.setRole}
                placeholder={isSolana ? 'Buys NVDAx every week' : 'Buys ETH on red days'}
                maxLength={ROLE_MAX}
                autoCapitalize="sentences"
                autoCorrect={false}
                editable={!a.made}
                accessibilityLabel="What it does"
              />
            </WField>
            <WField label="Works like">
              <View style={{ gap: wspace.x2 }} accessibilityRole="radiogroup">
                {CHAT_AGENTS.map((p) => (
                  <View key={p.id} style={{ flexDirection: 'row' }}>
                    <WChoice
                      title={p.name}
                      detail={p.role}
                      selected={a.style === p.id}
                      disabled={!!a.made}
                      onPress={() => a.setStyle(p.id)}
                    />
                  </View>
                ))}
              </View>
            </WField>
            <View style={{ flexDirection: 'row', gap: wspace.x3 }}>
              <View style={{ flex: 1 }}>
                <WField label="Daily limit · optional" hint="The executor holds it to this on every run.">
                  <WInput
                    value={a.limit}
                    onChangeText={(v) => a.setLimit(v.replace(/[^0-9.]/g, ''))}
                    placeholder="$ a day"
                    inputMode="decimal"
                    editable={!a.made}
                    accessibilityLabel="Daily limit, optional"
                  />
                </WField>
              </View>
              {n > 0 ? (
                <View style={{ flex: 1 }}>
                  <WField label="Each run" hint="What each picked strategy spends a run.">
                    <WInput
                      value={a.eachRun}
                      onChangeText={(v) => a.setEachRun(v.replace(/[^0-9.]/g, ''))}
                      placeholder="$ a run"
                      inputMode="decimal"
                      accessibilityLabel="Each run, in dollars"
                    />
                  </WField>
                </View>
              ) : null}
            </View>
            {a.error ? (
              <WText role="small" color={colors.down} accessibilityRole="alert">
                {a.error}
              </WText>
            ) : null}
            {a.made ? (
              <View style={{ flexDirection: 'row', gap: wspace.x2 }}>
                {n > 0 ? (
                  <Btn
                    variant="primary"
                    size="lg"
                    label={a.busy ? 'Adding' : `Add ${n} ${word}`}
                    loading={a.busy}
                    disabled={!a.ready}
                    onPress={() => void a.make()}
                    style={{ flex: 1 }}
                  />
                ) : null}
                <Btn size="lg" label={`Open ${a.made.name}`} onPress={() => a.openAgent(a.made!)} style={{ flex: 1 }} />
              </View>
            ) : (
              <Btn
                variant="primary"
                size="lg"
                label={a.busy ? 'Making' : n > 0 ? `Make agent · ${n} ${word}` : 'Make agent'}
                loading={a.busy}
                disabled={!a.ready}
                onPress={() => void a.make()}
                testID="web-new-agent-make"
              />
            )}
          </Panel>
        </View>
        <View style={{ flex: 1.25, minWidth: 0 }}>
          <Picker templates={a.templates} replays={a.replays} marks={a.marks} tradable={a.tradable} />
        </View>
      </View>
    </Page>
  );
}

/* ------------------------------------------------------------------ the picker */

function Picker({
  templates,
  replays,
  marks,
  tradable,
}: {
  templates: readonly StrategyTemplate[];
  replays: Record<string, Replay | undefined>;
  marks: Marks;
  /** What this network can settle, which the Solana list is built from: a failed read is said, never "nothing". */
  tradable: ReturnType<typeof useNewAgent>['tradable'];
}) {
  const chosen = useAgentStrategies((s) => s.chosen);
  const toggle = useAgentStrategies((s) => s.toggle);
  const choose = useAgentStrategies((s) => s.choose);
  const unchoose = useAgentStrategies((s) => s.unchoose);
  const [filter, setFilter] = useState<Filter>('all');
  // Sorted once every replay is in, so a row never moves under a pointer that is reaching for it.
  const settled = templates.every((t) => !t.replay || !!replays[t.key]);
  const visible = templates.filter((t) =>
    filter === 'all' ? true : filter === 'working' ? isWorking(replays[t.key]) : t.group === filter,
  );
  const ordered = settled ? [...visible].sort((x, y) => scoreOf(y, replays[y.key]) - scoreOf(x, replays[x.key])) : visible;
  const pickable = ordered.filter((t) => !t.needs || !!marks[t.needs]);
  const allPicked = pickable.length > 0 && pickable.every((t) => chosen.has(t.key));
  const keys = pickable.map((t) => t.key);
  return (
    <Panel
      title={chosen.size > 0 ? `Strategies · ${chosen.size} picked` : 'Strategies'}
      right={
        pickable.length > 0 ? (
          <Btn
            size="sm"
            variant="ghost"
            label={allPicked ? 'Clear all' : 'Select all'}
            accessibilityLabel={allPicked ? 'Clear every strategy showing' : 'Select every strategy showing'}
            onPress={() => (allPicked ? unchoose(keys) : choose(keys))}
          />
        ) : undefined
      }
      bodyStyle={{ gap: wspace.x3 }}
      testID="web-new-agent-strategies"
    >
      <WText role="small" color={colors.ink50}>
        {isSolana
          ? 'Pick any, or all. Recurring buys of the xStocks this network can settle. Nothing here is a promise.'
          : 'Pick any, or all. Each was replayed on the last 90 days of real prices, fees included. Nothing here is a promise.'}
      </WText>
      <TabStrip label="Show strategies" tabs={FILTERS} value={filter} onChange={setFilter} />
      {tradable.error && templates.length === 0 ? (
        <WError error={tradable.error} onRetry={tradable.reload} />
      ) : tradable.loading && templates.length === 0 ? (
        <SkeletonRows count={3} height={64} />
      ) : ordered.length === 0 ? (
        <WEmpty
          compact
          icon="strategies"
          title={
            templates.length === 0
              ? 'Nothing this network can settle is offered yet'
              : settled
                ? 'None of these made money over the last 90 days'
                : 'Still replaying these'
          }
        />
      ) : (
        <View style={{ gap: wspace.x2 }}>
          {ordered.map((t) => (
            <Row
              key={t.key}
              template={t}
              replay={replays[t.key]}
              marks={marks}
              selected={chosen.has(t.key)}
              onPress={() => toggle(t.key)}
            />
          ))}
        </View>
      )}
    </Panel>
  );
}

function Row({
  template,
  replay,
  marks,
  selected,
  onPress,
}: {
  template: StrategyTemplate;
  replay: Replay | undefined;
  marks: Marks;
  selected: boolean;
  onPress: () => void;
}) {
  // A range or a stop is drawn against today's price, so it waits for that price before it can be picked.
  const available = !template.needs || !!marks[template.needs];
  return (
    <Hoverable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected, disabled: !available }}
      accessibilityLabel={`${template.title}, ${template.what}`}
      disabled={!available}
      onPress={onPress}
      hoverStyle={selected ? null : { backgroundColor: wcolor.hover }}
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: wspace.x3,
        padding: wspace.x3,
        borderRadius: wradius.control,
        borderWidth: 1,
        borderColor: selected ? colors.ink70 : wcolor.border,
        backgroundColor: selected ? wcolor.selected : 'transparent',
      }}
    >
      <View
        style={{
          width: 18,
          height: 18,
          marginTop: 1,
          borderRadius: 5,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: selected ? 0 : 1.5,
          borderColor: colors.ink38,
          backgroundColor: selected ? colors.ink : 'transparent',
        }}
      >
        {selected ? <Icon name="check" size={12} color={colors.bg} strokeWidth={2.8} /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
          <WText role="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
            {template.title}
          </WText>
          {isWorking(replay) ? <Badge label="Working" tone="up" /> : null}
        </View>
        <WText role="small" color={colors.ink55} numberOfLines={2}>
          {template.what}
        </WText>
        <ReplayLine template={template} replay={replay} marks={marks} />
      </View>
    </Hoverable>
  );
}
