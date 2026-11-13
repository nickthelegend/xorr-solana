/**
 * The public pm-AMM numbers for one cluster, read from the chain history the server scans (2026-11-13: lifted out of
 * `app/stats.tsx` for the desktop page too). Read on open, every 60 seconds and on `refresh()`; a read that takes over
 * 45 seconds is abandoned and said to have timed out. A result is kept with the cluster it was read for, so switching
 * network never shows one network's numbers under the other's name.
 */
import { useEffect, useState } from 'react';
import { readPublicStats, type PublicStats, type StatsCluster } from '@/data/pmammStats';

export function usePublicStats(cluster: StatsCluster) {
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<{
    cluster: StatsCluster;
    data?: PublicStats;
    error?: string;
  }>();
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    let controller: AbortController | undefined;
    let timeout: ReturnType<typeof setTimeout>;
    const load = async () => {
      if (controller && !controller.signal.aborted) controller.abort();
      controller = new AbortController();
      setLoading(true);
      setResult(undefined);
      timeout = setTimeout(() => controller?.abort(), 45000);
      try {
        const data = await readPublicStats(cluster, controller.signal);
        if (active) setResult({ cluster, data });
      } catch (e) {
        if (active)
          setResult({
            cluster,
            error: controller.signal.aborted
              ? 'Chain history read timed out. Try refreshing.'
              : e instanceof Error
                ? e.message
                : 'Chain history unavailable. Try refreshing.',
          });
      } finally {
        clearTimeout(timeout);
        if (active) setLoading(false);
      }
    };
    void load();
    const interval = setInterval(() => {
      void load();
    }, 60000);
    return () => {
      active = false;
      clearTimeout(timeout);
      clearInterval(interval);
      controller?.abort();
    };
  }, [cluster, refresh]);
  const current = result?.cluster === cluster ? result : undefined;
  return { current, loading, refresh: () => setRefresh((v) => v + 1) };
}
