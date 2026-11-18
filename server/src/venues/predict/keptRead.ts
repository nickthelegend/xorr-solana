/**
 * A slow read that answers from its last result while the next one runs (2026-11-19).
 *
 * Triad's market list is a whole-program account scan on the public RPC. The first scan after the server started took
 * 26 s, and the 60-second cache made the person who arrived after it expired wait the full scan again, so the phone's
 * Predict tab sat on skeletons. Now:
 *
 *   - younger than `fresh`: the last result, no read;
 *   - older, but younger than `usable`: the last result at once, and one read starts behind it;
 *   - older than `usable`, or never read: the caller waits for the read.
 *
 * A failed read leaves the last good result in place (it is never replaced by an empty answer) and the next call
 * tries again. Reads never overlap: callers that arrive while one runs share it.
 */
export function keptRead<T>(read: () => Promise<T>, opts: { fresh: number; usable: number; now?: () => number }) {
  const now = opts.now ?? Date.now;
  let last: { at: number; value: T } | undefined;
  let running: Promise<T> | undefined;
  const start = () => {
    if (!running) {
      const p = read();
      running = p;
      // Cleared in the same step the result lands, so a call right after it starts a new read rather than reusing
      // this one.
      const done = () => {
        if (running === p) running = undefined;
      };
      p.then(
        (value) => {
          last = { at: now(), value };
          done();
        },
        done,
      );
    }
    return running;
  };
  return {
    get(): Promise<T> {
      const age = last ? now() - last.at : Infinity;
      if (last && age < opts.fresh) return Promise.resolve(last.value);
      const next = start();
      if (last && age < opts.usable) {
        // The caller is not waiting on this read, so its failure must not surface as an unhandled rejection.
        next.catch(() => undefined);
        return Promise.resolve(last.value);
      }
      return next;
    },
    /** Starts a read now unless one is running or the last result is fresh; for warming at startup. */
    warm(): void {
      if (last && now() - last.at < opts.fresh) return;
      start().catch(() => undefined);
    },
    /** When the result being served was read, or null before the first one. */
    readAt: (): number | null => last?.at ?? null,
  };
}
