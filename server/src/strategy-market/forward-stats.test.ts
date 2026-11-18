import { describe, expect, it } from 'vitest';
import { forwardStats } from './forward-stats.js';
import { limitRefusal, sizeFor } from './delivery.js';
import { qualifies } from './hire.js';

const listed = new Date('2026-11-01T00:00:00Z');
const sig = (seq: number, kind: string, at: string, body: Record<string, unknown>) => ({ seq, kind, at, body });

describe('forward stats from the chain', () => {
  it('start at zero days and no trades when nothing has happened', () => {
    const s = forwardStats([sig(1, 'listed', listed.toISOString(), {})], { firstListedAt: listed, now: listed.getTime() });
    expect(s).toMatchObject({ daysLive: 0, closedTrades: 0, hitRatePct: null, returnPct: 0, maxDrawdownPct: 0, open: null });
  });

  it('compound each closed trade by its size and mark an open one at the last live price', () => {
    const signals = [
      sig(1, 'listed', '2026-11-01T00:00:00Z', {}),
      sig(2, 'entry', '2026-11-02T00:00:00Z', { side: 'long', price: 100, sizePct: 50, leverage: 1 }),
      sig(3, 'exit', '2026-11-03T00:00:00Z', { netPct: 10 }),
      sig(4, 'entry', '2026-11-04T00:00:00Z', { side: 'short', price: 100, sizePct: 50, leverage: 2 }),
      sig(5, 'exit', '2026-11-05T00:00:00Z', { netPct: -20 }),
      sig(6, 'entry', '2026-11-06T00:00:00Z', { side: 'long', price: 50, sizePct: 100, leverage: 1 }),
    ];
    const s = forwardStats(signals, { firstListedAt: listed, mark: { price: 55, at: '2026-11-07T00:00:00Z' }, now: Date.parse('2026-11-11T00:00:00Z') });
    // 10,000 → +5% = 10,500 → −10% = 9,450 → open +10% on all of it = 10,395.
    expect(s.closedTrades).toBe(2);
    expect(s.wins).toBe(1);
    expect(s.hitRatePct).toBe(50);
    expect(s.returnPct).toBeCloseTo(3.95, 6);
    expect(s.maxDrawdownPct).toBeCloseTo(10, 6);
    expect(s.daysLive).toBe(10);
    expect(s.open).toMatchObject({ side: 'long', entryPrice: 50, markPrice: 55, unrealisedPct: 10 });
  });
});

describe('a subscriber’s limits', () => {
  const sub = { budget_usdc: '1000', limits: { maxUsdcPerTrade: 200, maxLeverage: 3, kinds: ['perp' as const], dailyLossStopUsdc: 50 } };

  it('size an entry from the budget, capped per trade', () => {
    expect(sizeFor(sub, 50)).toBe(200);
    expect(sizeFor({ ...sub, limits: {} }, 12.345)).toBe(123.45);
  });

  it('refuse a kind, a leverage, a loss stop and a dust size, each by name', () => {
    expect(limitRefusal(sub, { kind: 'xstock', leverage: 1, size: 100, lossToday: 0 })).toMatch(/allow perp only/);
    expect(limitRefusal(sub, { kind: 'perp', leverage: 5, size: 100, lossToday: 0 })).toMatch(/over your 3x/);
    expect(limitRefusal(sub, { kind: 'perp', leverage: 2, size: 100, lossToday: -50 })).toMatch(/daily loss stop/);
    expect(limitRefusal(sub, { kind: 'perp', leverage: 2, size: 0.5, lossToday: 0 })).toMatch(/smallest order/);
    expect(limitRefusal(sub, { kind: 'perp', leverage: 2, size: 100, lossToday: -10 })).toBeNull();
  });
});

describe("an agent's hiring criteria", () => {
  const c = { minDeflatedSharpe: 0.9, maxDrawdown: 20, kinds: ['xstock' as const, 'sol' as const], minDaysLive: 0 };
  it('take a listing that clears every bar and say why one does not', () => {
    expect(qualifies({ kind: 'xstock', deflatedSharpe: 0.96, backtestDrawdown: 12, forwardDrawdown: 3, daysLive: 0 }, c)).toEqual({ ok: true });
    expect(qualifies({ kind: 'perp', deflatedSharpe: 0.96, backtestDrawdown: 12, forwardDrawdown: 3, daysLive: 0 }, c)).toMatchObject({ ok: false, why: expect.stringContaining('perp') });
    expect(qualifies({ kind: 'sol', deflatedSharpe: 0.5, backtestDrawdown: 12, forwardDrawdown: 3, daysLive: 0 }, c)).toMatchObject({ ok: false, why: expect.stringContaining('deflated Sharpe') });
    expect(qualifies({ kind: 'sol', deflatedSharpe: 0.95, backtestDrawdown: 12, forwardDrawdown: 21, daysLive: 0 }, c)).toMatchObject({ ok: false, why: expect.stringContaining('forward record') });
  });
});
