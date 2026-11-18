import { describe, expect, it } from 'vitest';
import { genesisHash, signalHash, verifyChain, type SignalBody } from './chain.js';

const id = 'ms_test';

function build(n: number) {
  const rows: { seq: number; body: SignalBody; prev_hash: string; hash: string }[] = [];
  let prev = genesisHash(id);
  for (let seq = 1; seq <= n; seq++) {
    const body: SignalBody = { strategyId: id, seq, kind: seq === 1 ? 'listed' : seq % 2 ? 'exit' : 'entry', at: `2026-11-${10 + seq}T00:00:00.000Z`, instrument: 'SOL-PERP', price: 100 + seq };
    const hash = signalHash(prev, body);
    rows.push({ seq, body, prev_hash: prev, hash });
    prev = hash;
  }
  return rows;
}

describe('the signal chain', () => {
  it('verifies from genesis and reports the head', () => {
    const rows = build(5);
    expect(verifyChain(id, rows)).toEqual({ ok: true, length: 5, head: rows[4]!.hash });
  });

  it('hashes canonical JSON, so key order does not matter', () => {
    const body: SignalBody = { strategyId: id, seq: 1, kind: 'entry', at: 'x', instrument: 'SOL', price: 1 };
    const reordered = { price: 1, instrument: 'SOL', at: 'x', kind: 'entry', seq: 1, strategyId: id } as SignalBody;
    expect(signalHash('a', body)).toBe(signalHash('a', reordered));
  });

  it('an edited price breaks the chain at that signal', () => {
    const rows = build(5);
    rows[2]!.body = { ...rows[2]!.body, price: 999 };
    expect(verifyChain(id, rows)).toMatchObject({ ok: false, brokenAt: 3 });
  });

  it('a re-hashed edit still breaks at the next signal', () => {
    const rows = build(5);
    rows[2]!.body = { ...rows[2]!.body, price: 999 };
    rows[2]!.hash = signalHash(rows[2]!.prev_hash, rows[2]!.body);
    expect(verifyChain(id, rows)).toMatchObject({ ok: false, brokenAt: 4 });
  });

  it('a deleted signal is a gap', () => {
    const rows = build(5);
    rows.splice(1, 1);
    expect(verifyChain(id, rows)).toMatchObject({ ok: false, brokenAt: 3 });
  });

  it("another strategy's chain does not verify as this one", () => {
    expect(verifyChain('ms_other', build(3))).toMatchObject({ ok: false, brokenAt: 1 });
  });
});
