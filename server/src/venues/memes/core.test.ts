import { describe, expect, it } from 'vitest';
import { rawAmount, sellAmount } from './shared.js';
import { scoreSafety } from './safety.js';
import { latencyReport } from './latency.js';
describe('memecoin risk and amount boundaries without external mocks', () => {
  it('converts exact SOL presets to lamports without floating point', () => {
    expect(rawAmount('0.1', 9)).toBe(100000000n);
    expect(rawAmount('0.5', 9)).toBe(500000000n);
    expect(rawAmount('1', 9)).toBe(1000000000n);
  });
  it('rejects zero, overflow, exponent notation and excess precision', () => {
    for (const x of ['0', '-1', '1e9', 'NaN', '0.0000000001', '18446744073709551616'])
      expect(() => rawAmount(x, 9)).toThrow();
  });
  it('sells 25/50/100 percent exactly even above Number precision', () => {
    const b = 9007199254740993n;
    expect(sellAmount(b, 25)).toBe(b / 4n);
    expect(sellAmount(b, 50)).toBe(b / 2n);
    expect(sellAmount(b, 100)).toBe(b);
    expect(() => sellAmount(0n, 100)).toThrow();
    expect(() => sellAmount(1n, 25)).toThrow();
    expect(() => sellAmount(b, 75)).toThrow();
  });
  it('missing third-party and LP evidence cannot earn a favorable badge', () => {
    const result = scoreSafety({
      mintAuthority: null,
      freezeAuthority: null,
      top10AccountPct: 5,
      extensions: [],
      rug: null,
    });
    expect(result.badge).toBe('Unknown');
    expect(result.holders).toBeNull();
    expect(result.lpStatus).toBe('Unknown');
  });
  it('active authorities and concentration reduce the heuristic; rugged is zero', () => {
    const result = scoreSafety({
      mintAuthority: 'active',
      freezeAuthority: 'active',
      top10AccountPct: 75,
      extensions: [],
      rug: { rugged: true },
    });
    expect(result.score).toBe(0);
  });
  it('empty measured landing latency is null, never an invented zero', () => {
    expect(latencyReport('unused')).toMatchObject({ count: 0, p50Ms: null, p95Ms: null });
  });
});
