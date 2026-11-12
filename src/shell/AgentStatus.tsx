import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { usePoll } from '@/data/usePoll';
import { system } from '@/data/system';
import { solanaStandingOnChain } from '@/wallet/solanaStanding';
import { useStore } from '@/state/store';
import { Button, ErrorState, HoldButton, Tag, Text, colors, space } from '@/ui';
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
  return (
    <View style={{ gap: space.s10 }}>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: space.s12,
        }}
      >
        <View accessibilityLiveRegion="polite">
          <Tag
            label={`Agent · ${state.label}`}
            tone={state.label === 'Status unavailable' ? 'warn' : 'neutral'}
          />
        </View>
        <Button label="Kill switch" variant="ghost" onPress={() => router.push('/safety')} />
      </View>
      {controls && state.label === 'Running' ? (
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
      {controls && state.label === 'Paused' ? (
        <Button label="Review permissions" variant="ghost" onPress={() => router.push('/safety')} />
      ) : null}
      {state.error ? <ErrorState error={state.error} onRetry={() => void state.refresh()} /> : null}
      {error ? <ErrorState error={error} /> : null}
      {controls ? (
        <Text variant="footnote" color={colors.ink55}>
          Pause stops the agent loop. The kill switch revokes trading permission with your wallet.
        </Text>
      ) : null}
    </View>
  );
}
