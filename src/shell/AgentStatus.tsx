import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { usePoll } from '@/data/usePoll';
import { system } from '@/data/system';
import { solanaStandingOnChain } from '@/wallet/solanaStanding';
import { useStore } from '@/state/store';
import { Icon } from '@/design/Icon';
import { AgentMark, HoldButton, InlineError, Press, Text, colors, divider, radius, size, space } from '@/ui';
import { KillSwitchChip } from '@/ui/KillSwitchChip';
import type { ChainStandingKind } from '@/state/killSwitch';

export function useAgentStatus() {
  const address = useStore((s) => s.wallet?.address);
  const state = usePoll(async () => {
    if (!address) return { owner: address, standing: 'none' as ChainStandingKind, stopped: null };
    const [standing, stopped] = await Promise.all([
      solanaStandingOnChain(address, Date.now()),
      system.agentsStopped(),
    ]);
    return { owner: address, standing, stopped };
  }, 15_000);
  const current = state.data?.owner === address ? state.data : undefined;
  const label =
    state.error || current?.standing === 'unreadable'
      ? 'Status unavailable'
      : !current
        ? 'Checking'
        : current.standing !== 'live' || current.stopped?.stopped
          ? 'Paused'
          : 'Running';
  return { ...state, data: current, label };
}

/** Pause only calls the existing executor stop; the kill switch retains its wallet-signed on-chain flow. */
export function AgentStatus({
  controls = false,
  state,
}: {
  controls?: boolean;
  state: ReturnType<typeof useAgentStatus>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error>();
  const running = state.label === 'Running';
  const dot =
    state.label === 'Status unavailable' ? colors.warn : running ? colors.accent : colors.ink38;
  return (
    <View style={{ gap: space.s12 }}>
      <Press
        accessibilityRole="button"
        accessibilityLabel={`Agent ${state.label}. ${controls || running ? 'Open kill switch' : 'Open agent'}`}
        onPress={() => router.push(controls || running ? '/safety' : '/agent')}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.s10,
          minHeight: size.hit,
          paddingHorizontal: space.s14,
          borderRadius: radius.full,
          // A filled chip, as the reference fills its chips: no outline (2026-11-18).
          backgroundColor: colors.chip,
          alignSelf: controls ? 'stretch' : 'flex-start',
        }}
      >
        <View accessibilityLiveRegion="polite" style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} />
        <Text variant="rowPrimary" style={{ flexShrink: 1 }}>
          Agent {state.label.toLowerCase()}
        </Text>
        {controls ? <View style={{ flex: 1 }} /> : null}
        <Text variant="secondary" color={colors.ink55}>
          {controls ? 'Kill switch' : running ? 'Stop' : 'Open'}
        </Text>
        <Icon name="chevron" size={12} color={colors.ink38} />
      </Press>
      {controls && running ? (
        <HoldButton
          label="Hold to pause agent"
          loading={busy}
          onCommit={async () => {
            setBusy(true);
            setError(undefined);
            try {
              await system.stopAgents();
              await state.refresh();
            } catch (e) {
              setError(e instanceof Error ? e : new Error('Couldn’t pause agent'));
            } finally {
              setBusy(false);
            }
          }}
        />
      ) : null}
      {state.error ? <InlineError error={state.error} onRetry={() => void state.refresh()} /> : null}
      {error ? <InlineError error={error} /> : null}
    </View>
  );
}

/**
 * Home's agent row (LAYOUT-BLUEPRINT §1 block 8): the agent mark, what it is doing at `rowTitle`, and the kill-switch
 * chip on the right. It replaced the pill. A tap opens the kill switch while the agent runs and the agent otherwise.
 */
export function AgentRow({ state }: { state: ReturnType<typeof useAgentStatus> }) {
  const router = useRouter();
  const running = state.label === 'Running';
  const line =
    state.label === 'Running'
      ? 'Agent running'
      : state.label === 'Paused'
        ? 'Agent paused'
        : state.label === 'Checking'
          ? 'Checking your agent'
          : 'Agent status unavailable';
  return (
    <Press
      testID="home-agent-row"
      accessibilityRole="button"
      accessibilityLabel={`${line}. ${running ? 'Open kill switch' : 'Open agent'}`}
      onPress={() => router.push(running ? '/safety' : '/agent')}
      style={[{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.s12 }, divider]}
    >
      <AgentMark size={32} live={running} />
      <Text variant="rowTitle" numberOfLines={1} style={{ flex: 1 }}>
        {line}
      </Text>
      {state.data ? (
        <KillSwitchChip standing={state.data.standing} failed={!!state.error} />
      ) : (
        <Icon name="chevron" size={14} color={colors.ink55} />
      )}
    </Press>
  );
}
