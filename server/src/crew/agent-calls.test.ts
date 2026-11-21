/**
 * Which trail rows are a club agent's trades, and the call each one reads as (`crew/agent-calls.ts`).
 *
 * The rows are shaped exactly as the trading paths write them: the autonomous agent's entry (`bot/autonomous.ts`), a
 * strategy run named for its persona (`executor/run.ts`), and an exit the agent armed (`executor/solanaExits.ts`).
 */
import { describe, expect, it } from 'vitest';
import { belongsTo, callFromTrade, type TradeRow } from './agent-calls.js';

const scout = { agent_id: 'a-1', name: 'Momentum Scout', persona_id: 'momentum-scout', wallet_id: 'w-1' };

function row(over: Partial<TradeRow>): TradeRow {
  return {
    seq: '1',
    wallet_id: 'w-1',
    at: new Date('2026-11-21T10:00:00Z'),
    agent: 'Momentum Scout',
    action: 'Bought NVDAx',
    detail: 'Cleared the shelf on heavy volume.',
    amount: '$25.00',
    signature: 'sig',
    payload: {},
    strategy_agent: null,
    armed_by: null,
    ...over,
  };
}

describe('belongsTo', () => {
  it('claims its own entry by persona, by name, by an owned strategy and by an exit it armed', () => {
    expect(belongsTo(row({ agent: 'Someone', payload: { persona: 'momentum-scout' } }), scout)).toBe(true);
    expect(belongsTo(row({}), scout)).toBe(true);
    expect(belongsTo(row({ agent: 'xorr', strategy_agent: 'a-1' }), scout)).toBe(true);
    expect(belongsTo(row({ agent: 'xorr', action: 'Sold NVDAx', armed_by: 'Momentum Scout' }), scout)).toBe(true);
  });

  it('never claims another wallet’s trade, another agent’s, or the system acting as itself', () => {
    expect(belongsTo(row({ wallet_id: 'w-2' }), scout)).toBe(false);
    expect(belongsTo(row({ agent: 'Earnings Desk', payload: { persona: 'earnings-desk' } }), scout)).toBe(false);
    expect(belongsTo(row({ agent: 'xorr' }), { ...scout, name: 'xorr' })).toBe(false);
    expect(belongsTo(row({ agent: 'Basket' }), { ...scout, name: 'Basket' })).toBe(false);
  });
});

describe('callFromTrade', () => {
  it('reads an autonomous entry as a buy at its fill, with its size, stop and target', () => {
    const made = callFromTrade(
      row({
        payload: {
          symbol: 'NVDAx',
          price: 181.25,
          usd: 25,
          stopPrice: 172,
          targetPrice: 199,
          opening: 'Took the break over 180.',
        },
      }),
    );
    expect(made).toEqual({
      opens: true,
      call: {
        kind: 'stocks',
        market: 'NVDAx',
        venue: 'jupiter',
        side: 'buy',
        entryPrice: 181.25,
        sizeUsd: 25,
        tp: 199,
        sl: 172,
        note: 'Took the break over 180.',
      },
    });
  });

  it('reads an exit as a sell, its price from the sentence when the payload has none', () => {
    const made = callFromTrade(
      row({
        agent: 'xorr',
        action: 'Sold TSLAx',
        detail: 'TSLAx hit its stop: sold 0.120000 at $1,234.50 through Jupiter.',
        amount: '$148.14',
        payload: { side: 'sell' },
      }),
    );
    expect(made?.opens).toBe(false);
    expect(made?.call).toMatchObject({ market: 'TSLAx', side: 'sell', entryPrice: 1234.5, sizeUsd: 148.14 });
    expect(made?.call.tp).toBeUndefined();
    expect(made?.call.sl).toBeUndefined();
  });

  it('leaves a price it cannot read empty rather than guessing one', () => {
    expect(callFromTrade(row({ detail: 'No price here.', amount: '' }))?.call.entryPrice).toBeNull();
  });

  it('posts nothing for a market a member cannot copy from a call', () => {
    expect(callFromTrade(row({ action: 'Bought WETH', payload: { symbol: 'WETH' } }))).toBeNull();
    expect(callFromTrade(row({ action: 'Moved idle cash to Aave' }))).toBeNull();
  });
});
