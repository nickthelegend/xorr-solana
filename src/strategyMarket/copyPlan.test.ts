import { describe, expect, it } from 'vitest';
import { perTradeChoices, planFromParams, planLimits, planToParams, typeAmount } from './copyPlan';

describe('the copy plan', () => {
  it('survives the trip through route params', () => {
    const plan = { id: 'ms_abc', agentId: 'agent-1', amount: 250, perTrade: 62, stopPct: 10, auto: true, maxLev: 3 };
    expect(planFromParams(planToParams(plan))).toEqual(plan);
  });

  it('reads an empty choice as no choice, never as zero', () => {
    expect(planFromParams({ id: 'ms_abc', amount: '', stop: '0', perTrade: 'x' })).toEqual({
      id: 'ms_abc',
      agentId: null,
      amount: undefined,
      perTrade: null,
      stopPct: null,
      auto: false,
      maxLev: null,
    });
  });

  it('becomes the limits the executor reads, leverage only for a perp', () => {
    expect(planLimits({ perTrade: 50, stopPct: 20, maxLev: 3 }, true)).toEqual({ maxUsdcPerTrade: 50, stopLossPct: 20, maxLeverage: 3 });
    expect(planLimits({ perTrade: null, stopPct: 20, maxLev: 3 }, false)).toEqual({ stopLossPct: 20 });
    expect(planLimits({ perTrade: null, stopPct: null, maxLev: null }, true)).toEqual({});
  });

  it('offers per-trade caps as whole-dollar shares of the amount', () => {
    expect(perTradeChoices(500)).toEqual([null, 50, 125, 250]);
    expect(perTradeChoices(5)).toEqual([null, 1, 2]);
  });

  it('types an amount the way a money keypad should', () => {
    const typed = ['1', '2', '.', '5', '0', '9'].reduce(typeAmount, '');
    expect(typed).toBe('12.50');
    expect(typeAmount('0', '7')).toBe('7');
    expect(typeAmount('', '.')).toBe('0.');
    expect(typeAmount('1.5', '.')).toBe('1.5');
    expect(typeAmount('12', '⌫')).toBe('1');
    expect(typeAmount('999999', '9')).toBe('999999');
  });
});
