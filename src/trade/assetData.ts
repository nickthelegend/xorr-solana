/** The asset page's data, outside the route file so a list row can prefetch it before navigating. */
import { api } from '@/data/api';
import { system } from '@/data/system';
import { memes, type TokenPage } from '@/memes/api';
import { shellApi } from '@/shell/api';
import { compactMoney, price } from '@/ui';
import { eligibilityHeaders } from './api';
import { jupiterMarketSnapshot, type JupiterMarket } from './jupiterPrices';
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
  /** Stocks: the share's own price and the token's facts, as figures for the page's price block and stat grid. */
  stock?: { company: string; sector: string; sharePrice: number | null; liquidity: number | null };
  /** Perps: the venue's funding, where it reports one. */
  funding?: { ratePercent: number; interval: string; yearlyPercent: number | null } | null;
  /** Predictions on a venue with a book (Triad): the best resting orders per side, in cents, before the venue's fee. */
  book?: { yes: { ask: number | null; bid: number | null }; no: { ask: number | null; bid: number | null } } | null;
  /**
   * Predictions: what the Polymarket-style page draws above the book. The event this market is one outcome of and its
   * other outcomes (Triad's pools), the venue's side names, category and end time. Empty `outcomes` for a market of
   * its own.
   */
  predict?: {
    category?: string | null;
    image?: string | null;
    eventId?: string | null;
    eventTitle?: string | null;
    endTs?: number | null;
    volumeUsd?: number | null;
    yesLabel?: string | null;
    noLabel?: string | null;
    outcomes: {
      market: string;
      title: string;
      yesCents: number | null;
      noCents: number | null;
      tradable: boolean;
      volumeUsd: number | null;
      image: string | null;
    }[];
  };
  /** Memes: the token's market and the safety reads behind its badge. */
  meme?: {
    name: string;
    symbol: string;
    marketCap: number | null;
    fdv: number | null;
    liquidity: number | null;
    safety: NonNullable<TokenPage['safety']> | null;
    /** The token's logo, for a page opened without one from a list. */
    image?: string | null;
  };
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
      stock: {
        company: row.name.replace(/\s*xStock$/i, ''),
        sector: row.sector,
        sharePrice: row.underlyingPrice,
        liquidity: row.liquidityUsd,
      },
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
      meme: {
        name: row?.name ?? `${market.slice(0, 4)}\u2026${market.slice(-4)}`,
        symbol: row?.symbol ?? '',
        marketCap: row?.marketCapUsd ?? null,
        fdv: row?.fdvUsd ?? null,
        liquidity: row?.liquidityUsd ?? null,
        safety: token.safety ?? null,
        image: row?.imageUrl ?? null,
      },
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
      funding:
        funding?.ratePercent == null
          ? null
          : {
              ratePercent: funding.ratePercent,
              interval: funding.intervalSeconds >= 3600 ? `${funding.intervalSeconds / 3600}h` : `${funding.intervalSeconds}s`,
              yearlyPercent: funding.annualizedRatePercent,
            },
      rows: [['Max leverage', `${row.maxLeverage}×`], ...fundingRow],
    };
  }
  if (venue === 'jupiter') {
    const r = await api.get<JupiterMarket & { status: string }>(
      `/predict/jupiter/markets/${encodeURIComponent(market)}`,
      eligibilityHeaders(accepted),
    );
    return jupiterMarketSnapshot(r, kind, market, venue);
  }
  if (venue === 'triad') {
    const r = await api.get<{
      question: string;
      yesCents: number | null;
      noCents: number | null;
      yesLabel: string | null;
      noLabel: string | null;
      volumeUsdc: string | null;
      yesLiquidityUsdc: string | null;
      noLiquidityUsdc: string | null;
      endTs: number | null;
      resolved: boolean;
      tradable: boolean;
      feeBps?: number | null;
      book?: { yes: { ask: number | null; bid: number | null }; no: { ask: number | null; bid: number | null } };
      image?: string | null;
      category?: string | null;
      event?: string | null;
      eventTitle?: string | null;
      outcomes?: NonNullable<Snapshot['predict']>['outcomes'];
    }>(`/predict/triad/markets/${encodeURIComponent(market)}`);
    const cents = (v: number | null | undefined) => (v == null ? null : v * 100);
    const usdc = (v: string | null) => (v == null ? 'Not reported' : `${compactMoney(Number(v))} USDC`);
    const liquidity =
      r.yesLiquidityUsdc == null || r.noLiquidityUsdc == null
        ? null
        : Number(r.yesLiquidityUsdc) + Number(r.noLiquidityUsdc);
    return {
      asset: { kind, market, name: r.question, venue },
      price: r.yesCents == null ? null : r.yesCents / 100,
      ...(r.yesCents == null ? {} : { yes: r.yesCents }),
      ...(r.noCents == null ? {} : { no: r.noCents }),
      stat: r.resolved
        ? 'Resolved'
        : r.endTs
          ? `Ends ${new Date(r.endTs * 1000).toUTCString().slice(5, 16)}`
          : 'Open',
      tradable: r.tradable,
      resolved: r.resolved,
      predict: {
        category: r.category ?? null,
        image: r.image ?? null,
        eventId: r.event ?? null,
        eventTitle: r.eventTitle ?? null,
        endTs: r.endTs,
        volumeUsd: r.volumeUsdc == null ? null : Number(r.volumeUsdc),
        yesLabel: r.yesLabel,
        noLabel: r.noLabel,
        outcomes: r.outcomes ?? [],
      },
      book: r.book
        ? {
            yes: { ask: cents(r.book.yes.ask), bid: cents(r.book.yes.bid) },
            no: { ask: cents(r.book.no.ask), bid: cents(r.book.no.bid) },
          }
        : null,
      rows: [
        ...(r.yesLabel && r.noLabel ? ([['Outcomes', `${r.yesLabel} / ${r.noLabel}`]] as [string, string][]) : []),
        ['Volume', usdc(r.volumeUsdc)],
        ['Liquidity', liquidity == null ? 'Not reported' : `${compactMoney(liquidity)} USDC`],
        ...(r.feeBps == null
          ? []
          : ([['Market fee', `${(r.feeBps / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`]] as [string, string][])),
        ...(r.endTs ? ([['Ends', `${new Date(r.endTs * 1000).toUTCString().slice(5, 22)} UTC`]] as [string, string][]) : []),
        ['Settles', 'On chain, by the Triad program'],
      ],
    };
  }
  if (venue === 'world') {
    const r = await api.get<{
      title: string;
      symbol: string | null;
      collateral: string | null;
      lockedCash: string | null;
    }>(`/predict/world/markets/${encodeURIComponent(market)}`);
    return {
      asset: { kind, market, name: r.title, venue },
      price: null,
      stat: 'trades on world.xyz',
      // World quotes come from its own fill service, which has no public price; XORR reads the market and stops there.
      tradable: false,
      rows: [
        ...(r.symbol ? ([['Symbol', r.symbol]] as [string, string][]) : []),
        [
          'Collateral locked',
          r.lockedCash == null ? 'Not reported' : `${compactMoney(Number(r.lockedCash))} ${r.collateral ?? ''}`.trim(),
        ],
        ['Trade on', 'world.xyz'],
      ],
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
