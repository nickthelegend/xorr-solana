import { PredictionError } from './shared.js';

/**
 * A venue's part of a combined list, bounded in time (2026-11-19).
 *
 * `GET /predict/markets` waited for every venue, so the list took as long as the slowest one. Under the 100-user load
 * test (docs/v2/LOAD-TEST-2026-11-19.md) World's ranking, a ~60-batch account sweep on the public mainnet RPC, made
 * the whole list answer in 27 s at the median and time out at 30 s for almost half the requests, while Triad and
 * pm-AMM were ready. Now a venue that misses the deadline is reported as still loading and the rest answer. The read is
 * not cancelled: it keeps running and fills its venue's cache for the next request, and its outcome is never left as an
 * unhandled rejection.
 */
export function within<T>(read: Promise<T>, ms: number, venue: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new PredictionError(`${venue} is still loading; it will be in the list on a later refresh`, 502)),
      ms,
    );
    timer.unref?.();
  });
  read.catch(() => undefined);
  return Promise.race([read, late]).finally(() => clearTimeout(timer));
}
