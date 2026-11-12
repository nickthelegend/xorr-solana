/** Validate public oracle evidence, without reading any key or submitting a transaction. */
import { parseHermes, FEEDS, HERMES } from './pyth.mjs';
import { classifyOutcome } from './settlement.mjs';
export function verifyOracleEvidence(evidence) {
  const p = parseHermes(evidence.hermes, evidence.symbol, evidence.endTs);
  const source = new URL(`v2/updates/price/${evidence.endTs}`, `${HERMES}/`);
  source.searchParams.append('ids[]', FEEDS[evidence.symbol]);
  source.searchParams.set('encoding', 'hex');
  source.searchParams.set('parsed', 'true');
  if (
    evidence.feedId !== p.feedId ||
    evidence.rawPrice !== p.rawPrice ||
    evidence.rawConfidence !== p.rawConfidence ||
    evidence.exponent !== p.exponent ||
    evidence.publishTime !== p.publishTime ||
    evidence.requestedPublishTime !== evidence.endTs ||
    evidence.price !== p.price ||
    evidence.confidence !== p.confidence ||
    evidence.sourceUrl !== source.href ||
    !['yes', 'no'].includes(evidence.outcome) ||
    classifyOutcome(p, evidence.strike) !== evidence.outcome
  )
    throw new Error('Public evidence conflicts with its exact-time Pyth payload');
}
