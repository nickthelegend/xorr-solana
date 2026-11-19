import { describe, expect, it } from 'vitest';
import { onePoolPerToken } from './gecko.js';

const pool = (mint: string, pool: string, liquidityUsd: number | null) => ({ mint, pool, liquidityUsd });

describe('onePoolPerToken: the memes feed lists each token once', () => {
  it('keeps the first place in the list and the deepest pool for a token trending on two DEXes', () => {
    const out = onePoolPerToken([
      pool('A', 'a-pumpswap', 50_000),
      pool('B', 'b-raydium', 10_000),
      pool('A', 'a-meteora', 200_000),
    ]);
    expect(out.map((p) => p.mint)).toEqual(['A', 'B']);
    expect(out[0]!.pool).toBe('a-meteora');
  });
  it('treats unknown liquidity as zero and leaves a list without repeats as it was', () => {
    expect(onePoolPerToken([pool('A', 'a1', null), pool('A', 'a2', 1)])[0]!.pool).toBe('a2');
    const plain = [pool('A', 'a', 1), pool('B', 'b', 2)];
    expect(onePoolPerToken(plain)).toEqual(plain);
  });
});
