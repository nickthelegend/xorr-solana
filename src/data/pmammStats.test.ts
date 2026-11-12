import { describe, expect, it } from 'vitest';
import { collateralAmount, explorerUrl, isPublicStatsPage, statsCluster } from './pmammStats';

describe('public chain proof boundaries, no external mocks', () => {
  it('exempts only the two exact stats pages from identity initialization', () => {
    for (const path of ['/stats', '/stats/', '/predict/stats', '/predict/stats/'])
      expect(isPublicStatsPage(path)).toBe(true);
    for (const path of ['/stats-private', '/predict/hedge', '/stats/trade', '/trade', '/'])
      expect(isPublicStatsPage(path)).toBe(false);
  });
  it('defaults invalid or ambiguous network input to mainnet, never merges test activity', () => {
    for (const value of [undefined, 'other', ['devnet'], 'mainnet-beta'])
      expect(statsCluster(value)).toBe('mainnet-beta');
    expect(statsCluster('devnet')).toBe('devnet');
    expect(explorerUrl('tx', 'signature', 'devnet')).toMatch(/\?cluster=devnet$/);
    expect(explorerUrl('address', 'address', 'mainnet-beta')).not.toContain('cluster=devnet');
  });
  it('keeps unavailable values unavailable and preserves six decimals beyond JS integer precision', () => {
    expect(collateralAmount(null)).toBe('Unavailable');
    for (const invalid of ['', 'NaN', '1e6', '-1.000000', '1.0'])
      expect(collateralAmount(invalid)).toBe('Unavailable');
    // Formatting-only operands; not fabricated chain activity or a network response.
    expect(collateralAmount('9007199254740993.000001')).toBe('9,007,199,254,740,993.000001');
  });
});
