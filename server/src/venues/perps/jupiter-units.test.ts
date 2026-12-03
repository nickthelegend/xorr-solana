import { expect, it } from 'vitest';
import { fromMicroUsd, toMicroUsd, impactRatio } from './jupiter-units.js';
it('encodes TP/SL in Jupiter micro-USD and decodes dollar fields once', () => {
  expect(toMicroUsd(82.75)).toBe('82750000');
  expect(fromMicroUsd('82750000')).toBe(82.75);
  expect(fromMicroUsd('-1234567')).toBe(-1.234567);
  expect(fromMicroUsd(undefined)).toBeNull();
  expect(() => fromMicroUsd('82.75')).toThrow();
  for (const invalid of [0, -1, NaN, Infinity, 1e12]) expect(() => toMicroUsd(invalid)).toThrow();
});

it('rounds fractional on-chain price-impact exponents up and caps the result', () => {
  expect(impactRatio(16n, 1n, 1.25, 100n)).toBe(32n);
  expect(impactRatio(3n, 2n, 1.25, 100n)).toBe(2n);
  expect(impactRatio(16n, 1n, 1.25, 10n)).toBe(10n);
});
