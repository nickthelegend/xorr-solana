import { describe, expect, it, vi } from 'vitest';

vi.mock('../auth/privy.js', () => ({ verifyPrivyToken: vi.fn() }));
vi.mock('../db/index.js', () => ({ one: vi.fn(), pool: { query: vi.fn() }, tx: vi.fn() }));

const { payerIsMintAuthority } = await import('./faucet.js');

const PAYER = '4RELtciUA1a2vqkN2HWU4owJZgRHLZ1oeoY9khzaQxjW';
const CIRCLE = 'BJE5MMbqXjVwjAF7oxwPYXnTXDyspzZyt4vwenNw5ruG';
const mint = (mintAuthority: string | null) => ({ program: 'spl-token', parsed: { type: 'mint', info: { mintAuthority, decimals: 6 } } });

describe('payerIsMintAuthority: whether the faucet can mint this chain\'s USDC', () => {
  it('is true when the bootstrap made XORR\'s payer the mint authority', () => {
    expect(payerIsMintAuthority(mint(PAYER), PAYER)).toBe(true);
  });
  it('is false for USDC cloned from mainnet with Circle\'s authority, so the faucet says so instead of failing on chain', () => {
    expect(payerIsMintAuthority(mint(CIRCLE), PAYER)).toBe(false);
  });
  it('is false for a mint whose authority was burned', () => {
    expect(payerIsMintAuthority(mint(null), PAYER)).toBe(false);
  });
  it('is null (blocks nothing) when the account is missing, raw bytes, or not a parsed mint', () => {
    expect(payerIsMintAuthority(undefined, PAYER)).toBeNull();
    expect(payerIsMintAuthority(Buffer.alloc(82), PAYER)).toBeNull();
    expect(payerIsMintAuthority({ parsed: { info: {} } }, PAYER)).toBeNull();
  });
});
