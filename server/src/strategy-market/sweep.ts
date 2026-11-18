/**
 * The Strategy Market's share of the scheduler tick (2026-11-18). Runs only where the tick runs — on the process that
 * holds the scheduler's leader lock (`executor/leader.ts`), or from `POST /ops/tick` on a host with no long-running
 * process — so there is one forward runner, one hire sweep and one anchorer however many API copies are up.
 *
 * Each part is non-fatal to the others: a venue that does not answer must not stop the fees or the anchors.
 */
import { log } from '../http/request-id.js';
import { forwardSweep } from './forward.js';
import { hireSweep } from './hire.js';
import { feeSweep } from './fees.js';
import { strategyAnchorSweep } from './anchor.js';

export async function strategyMarketSweep(now: Date = new Date()) {
  const out = { evaluated: 0, signals: 0, subscribed: 0, unsubscribed: 0, fees: 0, anchored: 0 };
  try {
    const f = await forwardSweep(now.getTime());
    out.evaluated = f.evaluated;
    out.signals = f.signals;
  } catch (e) {
    log.error('[strategy-market] forward sweep failed:', e instanceof Error ? e.message : e);
  }
  try {
    const h = await hireSweep();
    out.subscribed = h?.subscribed ?? 0;
    out.unsubscribed = h?.unsubscribed ?? 0;
  } catch (e) {
    log.error('[strategy-market] hire sweep failed:', e instanceof Error ? e.message : e);
  }
  try {
    out.fees = await feeSweep();
  } catch (e) {
    log.error('[strategy-market] fee sweep failed:', e instanceof Error ? e.message : e);
  }
  try {
    out.anchored = (await strategyAnchorSweep())?.anchored ?? 0;
  } catch (e) {
    log.error('[strategy-market] anchor sweep failed:', e instanceof Error ? e.message : e);
  }
  return out;
}
