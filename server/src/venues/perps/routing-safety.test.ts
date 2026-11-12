import { describe, expect, it } from 'vitest';
import { bookQuote, canonicalJson, lotText } from './public-api.js';
import { decimal } from './bullet.js';
import { venueOf, venueIds } from './index.js';
import { registerMessage, submitMessage, messageStatus, verifyMessage } from './message-orders.js';
import { PublicKey } from '@solana/web3.js';
import bs58 from 'bs58';
const owner = 'FuueqefENiGEW6uMqZQgmwjzgpnb85EgUcZa5Em4PQh7';
describe('execution and comparison safety without external mocks', () => {
  it('rejects inherited properties as venues and keeps every public interface registered', () => {
    for (const id of venueIds) expect(venueOf(id).label.length).toBeGreaterThan(0);
    for (const id of ['__proto__', 'constructor', 'flash', 'percolator'])
      expect(() => venueOf(id)).toThrow('unknown');
  });
  it('walks executable prices by side, includes fees and rejects thin/slipping books', () => {
    const config = {
      market: 'SOL',
      mark: 100,
      maxLeverage: 20,
      lot: 0.01,
      minNotional: 10,
      feeRate: 0.0004,
      bids: [
        [99.9, 0.2],
        [99.8, 1],
      ] as const,
      asks: [
        [100.1, 0.2],
        [100.2, 1],
      ] as const,
    };
    const c = { ...config, bids: [...config.bids], asks: [...config.asks] },
      input = { market: 'SOL', side: 'long' as const, usd: 30, leverage: 2 };
    const q = bookQuote(input, c);
    expect(q.entryPrice).toBeCloseTo(100.1666666667);
    expect(q.fee).toBeCloseTo(q.notionalUsd * 0.0004);
    expect(bookQuote({ ...input, side: 'short' }, c).entryPrice).toBeCloseTo(99.8333333333);
    expect(() => bookQuote({ ...input, usd: 300 }, c)).toThrow('depth');
    expect(() => bookQuote({ ...input, slippageBps: 0 }, c)).toThrow('slippage');
    expect(() => bookQuote(input, { ...c, feeRate: NaN })).toThrow('fee');
  });
  it('uses deterministic Pacifica JSON and exact Bullet decimal limbs', () => {
    expect(canonicalJson({ z: 1, a: { z: 2, a: 'SOL' } })).toBe('{"a":{"a":"SOL","z":2},"z":1}');
    expect(decimal('83.01').toString('hex')).toBe('00000200000000006d20000000000000');
    expect(lotText(0.6099999999999999, 0.01)).toBe('0.61');
    expect(() => decimal('1e-6')).toThrow('decimal');
  });
  it('verifies Ed25519 RFC8032 public vector and refuses altered bytes', () => {
    const key = new PublicKey(
      Buffer.from('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a', 'hex'),
    ).toBase58();
    const sig = Buffer.from(
      'e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b',
      'hex',
    );
    expect(verifyMessage(key, new Uint8Array(), sig)).toBe(true);
    expect(verifyMessage(key, Buffer.from('changed'), sig)).toBe(false);
  });
  it('binds prepared messages to wallet and fixed venue destination before any IO', async () => {
    const candidate = {
      signing: 'message' as const,
      venue: 'pacifica',
      signWith: owner,
      endpoint: 'https://api.pacifica.fi/api/v1/orders/create_market',
      message: Buffer.from('reviewed').toString('base64'),
      payload: {},
      expiresAt: Date.now() + 30_000,
      clientOrderId: 'id',
      quote: null,
      simulation: 'unavailable' as const,
    };
    expect(() => registerMessage({ ...candidate, endpoint: 'https://example.com' })).toThrow(
      'destination',
    );
    const review = registerMessage(candidate);
    expect(() => messageStatus(PublicKey.default.toBase58(), review.tradeId)).toThrow(
      'FRESH_VENUE_REVIEW',
    );
    await expect(
      submitMessage(owner, review.tradeId, bs58.encode(new Uint8Array(64))),
    ).rejects.toThrow('signature');
    expect(messageStatus(owner, review.tradeId).status).toBe('reviewed');
  });
});
