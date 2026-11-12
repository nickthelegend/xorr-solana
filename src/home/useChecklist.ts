/**
 * The getting-started checklist's live state (2026-11-13): the facts `checklistSteps` ticks from, read from the chain
 * and the server, and a dismissal remembered per wallet on this device.
 */
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { repos } from '@/data';
import { me } from '@/data/me';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useAgentStatus } from '@/shell/AgentStatus';
import { useStore } from '@/state/store';
import { checklistOpen, checklistSteps } from './checklist';

const key = (address: string) => `xorr:checklist-dismissed:${address}`;

export function useChecklist() {
  const address = useStore((s) => s.wallet?.address);
  const balance = useAsync(() => repos.portfolio.balance(), [address]);
  const counts = useAsync(() => me.checklist(), [address]);
  const agent = useAgentStatus();
  useFreshOnReturn(balance, counts);
  const [dismissed, setDismissed] = useState<boolean | null>(null);

  useEffect(() => {
    if (!address) return;
    let alive = true;
    AsyncStorage.getItem(key(address))
      .then((v) => alive && setDismissed(v === '1'))
      .catch(() => alive && setDismissed(false));
    return () => {
      alive = false;
    };
  }, [address]);

  const b = balance.data;
  // Money the app counts: USDC or a stock. SOL alone pays network fees and is not a funded trading account.
  const funded = balance.error || !b ? null : b.total > 0;
  const steps = checklistSteps({
    funded,
    trades: counts.data ? counts.data.trades + counts.data.copies : null,
    crews: counts.data?.crews ?? null,
    agentStanding: agent.data?.standing ?? null,
    devices: counts.data?.devices ?? null,
    web: Platform.OS === 'web',
  });
  const dismiss = useCallback(async () => {
    setDismissed(true);
    if (address) await AsyncStorage.setItem(key(address), '1').catch(() => undefined);
  }, [address]);
  return {
    steps,
    done: steps.filter((s) => s.done).length,
    // Hidden until the dismissal is read, so a dismissed list never flashes back for a frame.
    open: dismissed !== null && checklistOpen(steps, dismissed),
    loading: balance.loading || counts.loading,
    error: counts.error,
    dismiss,
  };
}
