/** The asset page's data, outside the route file so a list row can prefetch it before navigating. */
import { api } from '@/data/api';
import { system } from '@/data/system';
import { memes } from '@/memes/api';
import { shellApi } from '@/shell/api';
import { compactMoney, price } from '@/ui';
import { eligibilityHeaders } from './api';
import type { Asset, Kind } from './model';
import { xorrApi } from './xorr';

export type Snapshot = {
  asset: Asset;
  price: number | null;
  /** 24h move in percent, where the venue reports one. */
  change?: number | null;
  stat: string;
  tradable: boolean;
  pool?: string;
  safety?: { badge: string; warning?: string };
  yes?: number | null;
  no?: number | null;
  rows?: [string, string][];
  resolved?: boolean;
  oracleNotice?: string;
};

export function snapshotKey(
  kind: string,
  venue: string,
  market: string,
  cluster?: string,
  accepted = false,
) {
  return `asset:${kind}:${venue}:${market}:${cluster ?? ''}:${accepted ? 1 : 0}`;
}

/** Everything the asset page needs before its chart: also called on a row's press-in, so the page opens filled. */
export async function loadSnapshot(
  kind: Kind,
  venue: string,
  market: string,
  clusterParam: string | undefined,
  accepted: boolean,
): Promise<Snapshot> {
  const valid = ['stocks', 'perps', 'predict', 'memes'].includes(kind) && !!market;
  if (!valid) throw new Error('Choose an asset from Trade.');
  if (kind === 'stocks') {
    const row = (await system.xstocks()).rows.find((r) => r.symbol === market);
    if (!row) throw new Error('This stock is not listed.');
    return {
      asset: { kind, market, name: row.symbol, venue: 'jupiter' },
      price: row.price,
      change: row.change24hPct,
      stat: row.name.replace(/\s*xStock$/i, ''),
      tradable: true,
      rows: [
        ['Sector', row.sector],
        ...(row.underlyingPrice == null
          ? []
          : ([['Share price', price(row.underlyingPrice)]] as [string, string][])),
        ['Liquidity', compactMoney(row.liquidityUsd)],
      ],
    };
  }
  if (kind === 'memes') {
    const token = await memes.token(market),
      row = token.market;
    return {
      asset: { kind, market, name: row?.symbol ?? market, venue: 'jupiter' },
      price: row?.priceUsd ?? null,
      stat: row?.name ?? `${market.slice(0, 4)}…${market.slice(-4)}`,
      pool: row?.pool ?? undefined,
      safety: token.safety
        ? { badge: token.safety.badge, warning: token.safety.warning }
        : { badge: 'Unknown', warning: 'Safety evidence unavailable.' },
      tradable: true,
      rows: [
        ['Market cap', compactMoney(row?.marketCapUsd)],
        ['Liquidity', compactMoney(row?.liquidityUsd)],
        ['Mint', `${market.slice(0, 4)}…${market.slice(-4)}`],
      ],
    };
  }
  if (kind === 'perps') {
    const [list, funding] = await Promise.all([
      shellApi.perps(venue),
      api
        .get<{
          ratePercent: number | null;
          annualizedRatePercent: number | null;
          intervalSeconds: number;
        }>(`/perps/${encodeURIComponent(venue)}/funding?market=${encodeURIComponent(market)}`)
        .catch(() => null),
    ]);
    const row = list.markets.find((r) => r.market === market);
    if (!row) throw new Error('This market is not listed at the selected venue.');
    const fundingRow: [string, string][] =
      funding?.ratePercent == null
        ? [['Funding', 'Not reported']]
        : [
            [
              'Funding',
              `${funding.ratePercent.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}% / ${funding.intervalSeconds >= 3600 ? `${funding.intervalSeconds / 3600}h` : `${funding.intervalSeconds}s`}`,
            ],
            ...(funding.annualizedRatePercent == null
              ? []
              : ([
                  [
                    'Funding, yearly',
                    `${funding.annualizedRatePercent.toLocaleString('en-US', { maximumFractionDigits: 2 })}%`,
                  ],
                ] as [string, string][])),
          ];
    return {
      asset: { kind, market, name: row.market, venue, maxLeverage: row.maxLeverage },
      price: row.markPrice,
      stat: `Perpetual · up to ${row.maxLeverage}×`,
      tradable: true,
      rows: [['Max leverage', `${row.maxLeverage}×`], ...fundingRow],
    };
  }
  if (venue === 'jupiter') {
    const r = await api.get<{
      marketId: string;
      title?: string;
      question?: string;
      status: string;
      tradable?: boolean;
      pricing?: { buyYesPriceUsd?: number | null; buyNoPriceUsd?: number | null };
    }>(`/predict/jupiter/markets/${encodeURIComponent(market)}`, eligibilityHeaders(accepted));
    const yes = r.pricing?.buyYesPriceUsd,
      no = r.pricing?.buyNoPriceUsd;
    return {
      asset: { kind, market, name: r.title ?? r.question ?? r.marketId, venue },
      price: yes ?? null,
      yes: yes == null ? null : yes * 100,
      no: no == null ? null : no * 100,
      stat: r.status,
      tradable: r.tradable === true,
    };
  }
  if (clusterParam) {
    if (!['devnet', 'mainnet-beta'].includes(clusterParam))
      throw new Error('Unknown market cluster.');
    const cluster = clusterParam as 'devnet' | 'mainnet-beta';
    const result = await xorrApi.markets(cluster),
      r = result.markets.find((m) => m.market === market);
    if (!r) throw new Error('This market is not a verified XORR market.');
    return {
      asset: { kind, market, name: r.name, venue, cluster },
      price: r.yesCents / 100,
      yes: r.yesCents,
      no: r.noCents,
      stat: r.resolved
        ? 'Resolved'
        : `Ends ${new Date(r.endTs * 1000).toUTCString().slice(5, 22)} UTC`,
      tradable: cluster === 'mainnet-beta' && r.tradable,
      resolved: r.resolved,
      oracleNotice: result.oracleNotice,
      rows: [
        [
          'Liquidity',
          `${r.effectiveLiquidityUsdc.toLocaleString('en-US')} ${cluster === 'devnet' ? 'mUSDC' : 'USDC'}`,
        ],
        ['Settles from', 'Pyth price'],
      ],
    };
  }
  const r = await api.get<{
    name: string;
    yesCents: number;
    noCents: number;
    tradable: boolean;
    effectiveLiquidityUsdc: number;
  }>(`/predict/pmamm/markets/${encodeURIComponent(market)}`);
  return {
    asset: { kind, market, name: r.name, venue },
    price: r.yesCents / 100,
    yes: r.yesCents,
    no: r.noCents,
    stat: 'pm-AMM',
    tradable: r.tradable,
    rows: [['Liquidity', `${price(r.effectiveLiquidityUsdc)} USDC`]],
  };
}

/** Keyed by market: opening another market on the same route starts clean, never with the last one's order open. */
