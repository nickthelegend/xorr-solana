/** How the crew room paces its held reads. */

/** Pause after a failed read, and between checks while the app is in the background. */
export const RETRY_MS = 3_000;
/** The shortest gap between two reads that brought nothing, whatever the server does. */
export const MIN_TURN_MS = 1_500;

/**
 * How long to wait before the next held read, given what the last one brought (null: it failed) and how long it took.
 *
 * A fast answer with nothing in it is a server that did not hold the read (an older build, a proxy), and reading again
 * at once would spin. A fast answer WITH messages is a held read woken by a post: the next one goes at once, or a burst
 * of messages arrives up to MIN_TURN_MS late (that pause was the whole of the load test's p95 crew delivery).
 */
export function turnPause(got: number | null, elapsedMs: number): number {
  if (got === null) return RETRY_MS;
  if (got === 0 && elapsedMs < MIN_TURN_MS) return MIN_TURN_MS;
  return 0;
}
