/**
 * Reads that failed while XORR was unreachable load again the moment it answers (2026-11-19).
 *
 * The connection banner said "Back online · screens behind this were out of date", but a tab that stays mounted —
 * Home above all — kept showing "Strategies didn't load" until someone pulled to refresh. This watches the health
 * check and, on its turn from unreachable to reachable, reloads every read that is holding an error. Reads that
 * succeeded are left alone.
 */
import { useEffect, useRef } from 'react';
import { useExecutorReachable } from '@/net/Reachability';
import type { AsyncState } from './useAsync';

export function useRetryOnReconnect(...reads: Pick<AsyncState<unknown>, 'error' | 'reload'>[]): void {
  const reachable = useExecutorReachable();
  const was = useRef(reachable);
  const latest = useRef(reads);
  useEffect(() => {
    latest.current = reads;
  });
  useEffect(() => {
    const cameBack = !was.current && reachable;
    was.current = reachable;
    if (!cameBack) return;
    for (const read of latest.current) if (read.error) read.reload();
  }, [reachable]);
}
