/** XORR's dedicated creators, verified on chain. HTTP never imports the keeper signer. */
import { createRequire } from 'node:module';
import { readdir } from 'node:fs/promises';
import { PublicKey } from '@solana/web3.js';
import type { MarketAccount } from '@pm-amm/sdk';
import { connectionFor, guard, MINT, PROGRAM as PROGRAM_ID } from '../../../keeper/guards.mjs';
import { publicCreator, RESOLUTIONS_DIR, readJson } from '../../../keeper/paths.mjs';
import { TEMPLATES, marketIdFor, questionFor } from '../../../keeper/markets.mjs';
import {
  scanMarketHistory,
  verifyResolutionTransaction,
  type ChainStats,
} from '../../../keeper/stats.mjs';
import { verifyOracleEvidence } from '../../../keeper/evidence.mjs';
import { mainnetConnection } from '../perps/shared.js';
import { marketState } from './pmamm-math.js';
import { address, PredictionError, USDC } from './shared.js';
import { hedgeSide } from './xorr-hedge.js';

const { PmAmmClient } = createRequire(import.meta.url)(
  '@pm-amm/sdk',
) as typeof import('@pm-amm/sdk');
export type Cluster = 'devnet' | 'mainnet-beta';
export const mainnetBlock =
  'BLOCKED: Nick must fund a creator wallet and explicitly approve mainnet';
export const oracleNotice =
  'Creator-operated Pyth resolution. Signed oracle bytes and confirmed resolution evidence are published; pm-AMM does not verify Pyth on chain. Missing exact-time prices or ambiguous confidence intervals stay unresolved. xStock reference markets use the underlying equity/USD feed, not the token price.';

async function context(cluster: Cluster, archive = false) {
  const creator =
    cluster === 'devnet' ? await publicCreator() : process.env.XORR_MARKETS_MAINNET_CREATOR;
  if (!creator)
    throw new PredictionError('Setup required: XORR_MARKETS_MAINNET_CREATOR; ' + mainnetBlock, 409);
  const authority = address(creator);
  const connection =
    cluster === 'devnet'
      ? connectionFor(archive ? process.env.XORR_MARKETS_ARCHIVE_RPC : undefined)
      : await mainnetConnection(
          archive && process.env.XORR_MARKETS_ARCHIVE_RPC
            ? 'XORR_MARKETS_ARCHIVE_RPC'
            : 'PMAMM_RPC',
        );
  if (cluster === 'devnet') await guard(connection);
  const collateral = cluster === 'devnet' ? new PublicKey(MINT) : USDC;
  return {
    creator,
    authority,
    connection,
    collateral,
    client: PmAmmClient.readOnly(connection, new PublicKey(PROGRAM_ID), collateral),
  };
}

/** Identity is both creator + deterministic XORR v2 template PDA, never a title match alone. */
export function templateFor(m: MarketAccount, creator: string) {
  const name = Buffer.from(m.name).toString('utf8').replace(/\0+$/, '');
  const match = name.match(/^(SOL|BTC|ETH|NVDAx ref|TSLAx ref|AAPLx ref) above \$(\d+) at /);
  if (!match || !m.authority.equals(address(creator))) return null;
  const symbol = match[1]!.replace(' ref', ''),
    strike = match[2]!,
    endTs = m.endTs.toNumber();
  if (BigInt(strike) <= 0n || name !== questionFor(symbol, strike, endTs)) return null;
  const template = TEMPLATES.find(
    (t) => t.symbol === symbol && String(marketIdFor(creator, t, endTs)) === m.marketId.toString(),
  );
  return template
    ? {
        symbol,
        strike,
        endTs,
        periodSeconds: template.periodSeconds,
        reference: template.reference ?? null,
      }
    : null;
}
export async function xorrMarkets(cluster: Cluster, includeClosed = false) {
  const c = await context(cluster);
  const rows = await c.client.fetchAllMarkets();
  const markets = rows.flatMap(({ publicKey, account: m }) => {
    const template = templateFor(m, c.creator);
    if (
      !template ||
      !m.collateralMint.equals(c.collateral) ||
      !c.client.marketPda(m.marketId.toNumber()).equals(publicKey)
    )
      return [];
    const state = marketState(m),
      tradable = !state.expired && !state.resolved && state.lEff > 0;
    if (!includeClosed && !tradable) return [];
    return [
      {
        ...template,
        market: publicKey.toBase58(),
        creator: c.creator,
        name: Buffer.from(m.name).toString('utf8').replace(/\0+$/, ''),
        cluster,
        yesCents: state.price * 100,
        noCents: (1 - state.price) * 100,
        resolved: m.resolved,
        winner: state.winner,
        tradable,
        effectiveLiquidityUsdc: state.lEff / 1e6,
        collateralMint: c.collateral.toBase58(),
        economicHedge: cluster === 'mainnet-beta',
        evidencePath: `/predict/resolutions/${publicKey.toBase58()}?cluster=${cluster}`,
      },
    ];
  });
  return {
    creator: c.creator,
    cluster,
    markets,
    mainnetCreation: mainnetBlock,
    oracleNotice,
    observedAt: new Date().toISOString(),
  };
}

export async function resolutions(cluster: Cluster, market?: string) {
  // Only serve fixed public evidence filenames, then bind them to current chain state.
  const { markets } = await xorrMarkets(cluster, true);
  if (cluster !== 'devnet') return { cluster, data: [], status: mainnetBlock };
  let names: string[];
  try {
    names = await readdir(RESOLUTIONS_DIR);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') names = [];
    else throw e;
  }
  const data: unknown[] = [];
  for (const m of markets.filter((m) => !market || m.market === market)) {
    if (!names.includes(`${m.market}.json`)) continue;
    const evidence = (await readJson(new URL(`${m.market}.json`, RESOLUTIONS_DIR), null)) as Record<
      string,
      unknown
    > | null;
    if (
      !evidence ||
      evidence.market !== m.market ||
      evidence.creator !== m.creator ||
      evidence.cluster !== cluster ||
      evidence.collateralMint !== m.collateralMint ||
      evidence.question !== m.name ||
      evidence.strike !== m.strike ||
      evidence.symbol !== m.symbol ||
      evidence.endTs !== m.endTs ||
      evidence.publishTime !== m.endTs ||
      evidence.resolveTransaction !==
        `https://explorer.solana.com/tx/${evidence.resolveSignature}?cluster=devnet` ||
      !m.resolved ||
      evidence.outcome !== m.winner ||
      typeof evidence.resolveSignature !== 'string'
    )
      throw new PredictionError('Published resolution evidence does not match chain state', 502);
    const c = await context(cluster);
    const status = (
      await c.connection.getSignatureStatuses([evidence.resolveSignature], {
        searchTransactionHistory: true,
      })
    ).value[0];
    if (
      !status ||
      status.err ||
      !['confirmed', 'finalized'].includes(status.confirmationStatus ?? '')
    )
      throw new PredictionError('Resolution evidence transaction is not confirmed', 502);
    verifyOracleEvidence(evidence);
    const tx = await c.connection.getParsedTransaction(evidence.resolveSignature, {
      commitment: 'confirmed',
      maxSupportedTransactionVersion: 0,
    });
    if (!tx || !verifyResolutionTransaction(tx, m.market, m.creator, String(evidence.outcome)))
      throw new PredictionError(
        'Resolution transaction does not prove this market outcome; archive RPC required',
        502,
      );
    data.push(evidence);
  }
  return { cluster, data, oracleNotice };
}

const statsCache = new Map<
  string,
  {
    at: number;
    pending: boolean;
    promise: Promise<ChainStats & { creator: string; mainnetCreation: string }>;
  }
>();
export async function stats(cluster: Cluster) {
  const c = await context(cluster, true),
    key = `${cluster}:${c.creator}`;
  const cached = statsCache.get(key);
  if (cached && (cached.pending || Date.now() - cached.at < 60000)) return cached.promise;
  const entry = {
    at: Date.now(),
    pending: true,
    promise: (async () => {
      const { markets } = await xorrMarkets(cluster, true);
      // No DB, keeper journal, oracle file, or API total participates in this scan.
      const result = await scanMarketHistory(markets, c.connection, {
        cluster,
        collateralMint: c.collateral.toBase58(),
      });
      return {
        ...result,
        creator: c.creator,
        program: PROGRAM_ID,
        collateralMint: c.collateral.toBase58(),
        commitment: 'confirmed' as const,
        scope:
          'Currently discoverable market accounts verified by creator, collateral and deterministic XORR v2 template PDA; all available history including closed-to-trading markets. Closed/deallocated accounts are not indexed.',
        mainnetCreation: mainnetBlock,
      };
    })(),
  };
  statsCache.set(key, entry);
  try {
    const result = await entry.promise;
    entry.at = Date.now();
    entry.pending = false;
    return result;
  } catch (e) {
    if (statsCache.get(key) === entry) statsCache.delete(key);
    throw e;
  }
}

export async function hedge(input: { market: string; side: 'long' | 'short'; entryPrice: number }) {
  // Mainnet positions can ONLY hedge in mainnet USDC; devnet is never an economic hedge.
  if (!process.env.XORR_MARKETS_MAINNET_CREATOR)
    return { proposal: null, status: mainnetBlock, cluster: 'mainnet-beta', economicHedge: false };
  const { markets } = await xorrMarkets('mainnet-beta');
  const candidates = markets
    .flatMap((m) => {
      const side = hedgeSide(input, m);
      return side ? [{ ...m, side }] : [];
    })
    .sort(
      (a, b) =>
        Math.abs(Number(a.strike) - input.entryPrice) -
          Math.abs(Number(b.strike) - input.entryPrice) || a.endTs - b.endTs,
    );
  return {
    proposal: candidates[0] ?? null,
    status: candidates.length ? 'Wallet review required' : 'No matching live XORR market',
    cluster: 'mainnet-beta',
    economicHedge: candidates.length > 0,
    coverage:
      'Pays on the adverse side of the threshold at expiry. Premium, fees, basis, liquidation and losses before expiry remain risks; this does not guarantee loss coverage.',
  };
}
