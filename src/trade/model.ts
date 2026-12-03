/** Pure review identity: editing any reviewed input invalidates the prepared bytes. */
export type Kind = 'stocks' | 'perps' | 'predict' | 'memes';
export type Action = 'buy' | 'sell' | 'long' | 'short' | 'yes' | 'no' | 'claim' | 'close' | 'tpsl' | 'deposit' | 'withdraw' | 'lp-deposit' | 'lp-withdraw' | 'redeem-pair';
export type Asset = {
  kind: Kind;
  market: string;
  name: string;
  venue: string;
  cluster?: 'devnet' | 'mainnet-beta';
  maxLeverage?: number;
  position?: string;
  traderPdaIndex?: number;
  subaccountIndex?: number;
};
export type Order = {
  kind: Kind;
  market: string;
  action: Action;
  amount: string;
  slippageBps: number;
  venue?: string;
  leverage?: number;
  percent?: 25 | 50 | 100;
  position?: string;
  takeProfit?: number;
  stopLoss?: number;
  traderPdaIndex?: number;
  subaccountIndex?: number;
  /** XORR Markets in test mUSDC only. Absent means mainnet. */
  cluster?: 'devnet';
};
export function orderFor(
  asset: Asset,
  action: Action,
  amount: string,
  slippageBps: number,
  leverage: number,
  percent: 25 | 50 | 100,
  takeProfit?: number,
  stopLoss?: number,
): Order {
  // A devnet market is an XORR Market in test mUSDC: only its own pm-AMM order may say devnet.
  if (asset.cluster === 'devnet') {
    if (asset.kind !== 'predict' || asset.venue !== 'pmamm')
      throw new Error('Devnet markets trade on XORR Markets only.');
    return {
      kind: asset.kind,
      market: asset.market,
      action,
      amount,
      slippageBps,
      venue: asset.venue,
      cluster: 'devnet',
    };
  }
  const base = { kind: asset.kind, market: asset.market, action, amount, slippageBps };
  if (asset.kind === 'perps')
    return {
      ...base,
      venue: asset.venue,
      leverage,
      position: asset.position,
      traderPdaIndex: asset.traderPdaIndex,
      subaccountIndex: asset.subaccountIndex,
      takeProfit,
      stopLoss,
    };
  if (asset.kind === 'predict') return { ...base, venue: asset.venue, position: asset.position };
  if (asset.kind === 'memes' && action === 'sell') return { ...base, percent };
  return base;
}
export function reviewKey(order: Order, owner?: string) {
  return JSON.stringify([order, owner]);
}
export function usableReview(
  prepared: { key: string; at: number } | undefined,
  key: string,
  now: number,
) {
  return !!prepared && prepared.key === key && now >= prepared.at && now - prepared.at < 30_000;
}
export const venueName = (v: string) =>
  ({
    phoenix: 'Phoenix',
    jupperps: 'Jupiter Perps',
    pacifica: 'Pacifica',
    adrena: 'Adrena',
    velocity: 'Velocity',
    bullet: 'Bullet',
    bulk: 'Bulk',
    pmamm: 'pm-AMM',
    jupiter: 'Jupiter',
    pump: 'Pump',
    gmtrade: 'GMTrade',
    triad: 'Triad',
    world: 'World',
  })[v] ?? v;
export function amountUnit(asset: Asset, action: Action) {
  if (action === 'deposit' || action === 'withdraw') return 'USDC';
  if (action === 'redeem-pair') return 'YES/NO pairs';
  return asset.kind === 'memes'
    ? action === 'sell'
      ? '% of spendable balance'
      : 'SOL'
    : asset.kind === 'stocks' && action === 'sell'
      ? `${asset.market} shares`
      : asset.kind === 'perps'
        ? 'USD sizing budget'
        : asset.cluster === 'devnet'
          ? 'test mUSDC'
          : 'USDC';
}

/**
 * A typed amount, kept to what the keypad would allow: digits and one point, at most `decimals` places after it, no
 * leading zeros. The docked ticket's field goes through this so a paste cannot put "1,000.5x" into an order.
 */
export function typedAmount(text: string, decimals: number): string {
  const clean = text.replace(/[^0-9.]/g, '');
  const [whole = '', ...rest] = clean.split('.');
  const w = whole.replace(/^0+(?=\d)/, '');
  if (!rest.length) return w;
  return `${w || '0'}.${rest.join('').slice(0, decimals)}`;
}
