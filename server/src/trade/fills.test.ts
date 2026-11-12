/** What a confirmed transaction's balance changes say a fill was: units, price and notional, or unknown. */
import { describe, expect, it } from 'vitest';
import { executed, solSpent, USDC, type ConfirmedMeta, type FillOrder } from './fills.js';

const owner = 'Owner1111111111111111111111111111111111111';
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const meme: FillOrder = { kind: 'memes', market: BONK, venue: 'jupiter', side: 'buy', amount: '0.5', amountUnit: 'SOL', mint: BONK };

describe('a meme fill', () => {
  // 0.5 SOL into BONK on a first buy: the token account it opened holds 0.00203928 SOL of rent, and 5,000 lamports fee.
  const meta: ConfirmedMeta = {
    fee: 5_000,
    preBalances: [2_000_000_000, 0, 0],
    postBalances: [2_000_000_000 - 500_000_000 - 2_039_280 - 5_000, 0, 2_039_280],
    preTokenBalances: [],
    postTokenBalances: [{ accountIndex: 2, mint: BONK, owner, uiTokenAmount: { amount: '2000000000000', decimals: 5 } }],
  };

  it('prices in SOL per token, leaving out the rent of the account the buy opened', () => {
    expect(solSpent(meta, owner)).toBeCloseTo(0.5, 9);
    const e = executed(meme, meta, owner);
    expect(e).toMatchObject({ units: 20_000_000, notional: 0.5, notionalUnit: 'SOL', priceUnit: 'SOL', networkFeeLamports: 5_000 });
    expect(e.price).toBeCloseTo(0.5 / 20_000_000, 15);
  });

  it('reads as unknown when the balances moved the wrong way for the side', () => {
    expect(executed({ ...meme, side: 'sell' }, meta, owner)).toMatchObject({ units: null, price: null, notional: null });
  });
});

describe('a stock fill', () => {
  it('counts only the owner’s accounts', () => {
    const meta: ConfirmedMeta = {
      fee: 5_000,
      preBalances: [1, 1],
      postBalances: [1, 1],
      preTokenBalances: [{ accountIndex: 1, mint: USDC, owner: 'someone-else', uiTokenAmount: { amount: '100000000', decimals: 6 } }],
      postTokenBalances: [{ accountIndex: 1, mint: USDC, owner: 'someone-else', uiTokenAmount: { amount: '0', decimals: 6 } }],
    };
    const order: FillOrder = { kind: 'stocks', market: 'NVDAx', venue: 'jupiter', side: 'buy', amount: '100', amountUnit: 'USDC', mint: 'NVDA' };
    expect(executed(order, meta, owner)).toMatchObject({ price: null, units: null, networkFeeLamports: 5_000 });
  });
});

describe('a prediction or perp fill', () => {
  it('keeps the USDC that moved and no per-unit price, which is the venue’s own account', () => {
    const meta: ConfirmedMeta = {
      fee: 5_000,
      preBalances: [1],
      postBalances: [1],
      preTokenBalances: [{ accountIndex: 1, mint: USDC, owner, uiTokenAmount: { amount: '20000000', decimals: 6 } }],
      postTokenBalances: [{ accountIndex: 1, mint: USDC, owner, uiTokenAmount: { amount: '10000000', decimals: 6 } }],
    };
    const order: FillOrder = { kind: 'predict', market: 'm', venue: 'pmamm', side: 'yes', amount: '10', amountUnit: 'USDC' };
    expect(executed(order, meta, owner)).toMatchObject({ notional: 10, notionalUnit: 'USD', price: null, units: null });
  });
});
