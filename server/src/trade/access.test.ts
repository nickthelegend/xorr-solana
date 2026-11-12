import { expect, it } from 'vitest';
import { assertTradeAccess } from './access.js';
it('rechecks Jupiter region and acceptance at submission without an external API', () => {
  expect(() => assertTradeAccess('jupiter')).toThrow('Verified caller region required');
  expect(() =>
    assertTradeAccess('jupiter', { country: 'US', predictionEligibility: true }),
  ).toThrow('unavailable in this region');
  expect(() => assertTradeAccess('jupiter', { country: 'GB' })).toThrow(
    'eligibility acceptance required',
  );
  expect(() =>
    assertTradeAccess('jupiter', { country: 'GB', predictionEligibility: true }),
  ).not.toThrow();
  expect(() => assertTradeAccess(undefined)).not.toThrow();
});
