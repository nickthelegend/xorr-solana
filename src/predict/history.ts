/**
 * A Triad market's chance over time, as the server has read it from the market's fills on Solana
 * (`server/src/venues/predict/triad-history.ts`, 2026-11-18).
 *
 * The server reads a market's history a few transactions at a time on the public RPC, so a market opened for the first
 * time answers "pending" for a minute or two. This asks again every 12 seconds while any line is pending or still being
 * read, keeps the last answer on screen meanwhile, and stops once every line is complete.
 */
import { useEffect, useRef, useState } from 'react';
import { api } from '@/data/api';
import type { Mark } from './chanceGeometry';

export type HistoryWindow = '1d' | '1w' | '1m' | 'all';
export const HISTORY_WINDOWS: readonly { value: HistoryWindow; label: string }[] = [
  { value: '1d', label: '1D' },
  { value: '1w', label: '1W' },
  { value: '1m', label: '1M' },
  { value: 'all', label: 'All' },
];

export type HistoryAnswer = {
  window: HistoryWindow;
  series: Record<string, { marks: Mark[]; examined: number; complete: boolean; refreshedAt: string | null }>;
  pending: string[];
  source: string;
};

const POLL_MS = 12_000;

export function useChanceHistory(venue: string, markets: readonly string[], window: HistoryWindow) {
  const key = markets.join(',');
  const [data, setData] = useState<HistoryAnswer | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [tick, setTick] = useState(0);
  const shown = useRef('');
  const enabled = venue === 'triad' && markets.length > 0;

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const want = `${key}:${window}`;
    // A new market or range clears the old lines rather than drawing one market's history under another's name.
    if (shown.current !== want) setData(null);
    api
      .get<HistoryAnswer>(`/predict/triad/history?markets=${encodeURIComponent(key)}&window=${window}`)
      .then((answer) => {
        if (!alive) return;
        shown.current = want;
        setData(answer);
        setError(null);
        const reading = answer.pending.length > 0 || Object.values(answer.series).some((s) => !s.complete);
        if (reading) timer = setTimeout(() => setTick((t) => t + 1), POLL_MS);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setError(e instanceof Error ? e : new Error(String(e)));
      });
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [enabled, key, window, tick]);

  return {
    data: enabled ? data : null,
    error: enabled ? error : null,
    loading: enabled && !data && !error,
    reload: () => setTick((t) => t + 1),
  };
}
