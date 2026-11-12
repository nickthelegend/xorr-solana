import {
  unpackMint,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  getExtensionTypes,
} from '@solana/spl-token';
import { cached, connection, json, mintKey, numberOrNull } from './shared.js';

type RugReport = {
  mint?: string;
  score?: number;
  score_normalised?: number;
  rugged?: boolean;
  totalHolders?: number;
  topHolders?: Array<{ owner?: string; address?: string; pct?: number }>;
  markets?: Array<{
    pubkey?: string;
    marketType?: string;
    lp?: { lpLockedPct?: number; lpLockedUSD?: number; lpUnlocked?: number };
  }>;
  risks?: Array<{ name?: string; level?: string; description?: string }>;
};
export function rugcheck(mint: string) {
  mintKey(mint);
  return cached(`rug:${mint}`, 60_000, async () => {
    const report = await json<RugReport>(
      `https://api.rugcheck.xyz/v1/tokens/${mint}/report`,
      'RugCheck',
    );
    if (report.mint !== mint) throw new Error('RugCheck returned a different mint');
    return report;
  });
}
export type SafetyEvidence = {
  mintAuthority: string | null;
  freezeAuthority: string | null;
  top10AccountPct: number | null;
  extensions: number[];
  rug: RugReport | null;
};
const known = new Map<string, { badge: string; score: number; expires: number }>();
export function knownSafety(mint: string) {
  const item = known.get(mint);
  if (!item || item.expires <= Date.now()) {
    known.delete(mint);
    return null;
  }
  return { badge: item.badge, score: item.score };
}
/** XORR heuristic, not RugCheck's score. Missing evidence cannot earn a favorable badge. */
export function scoreSafety(e: SafetyEvidence) {
  const markets = e.rug?.markets ?? [];
  const lp = markets.map((m) => ({
    pool: m.pubkey ?? null,
    type: m.marketType ?? null,
    lockedPct: numberOrNull(m.lp?.lpLockedPct),
    lockedUsd: numberOrNull(m.lp?.lpLockedUSD),
  }));
  const lpKnown = lp.length > 0 && lp.every((p) => p.lockedPct !== null && p.lockedPct <= 100);
  const incomplete =
    !e.rug ||
    !Array.isArray(e.rug.risks) ||
    numberOrNull(e.rug.score) === null ||
    e.top10AccountPct === null ||
    !lpKnown;
  let score = 100;
  if (e.mintAuthority) score -= 30;
  if (e.freezeAuthority) score -= 25;
  if (e.top10AccountPct === null) score -= 20;
  else if (e.top10AccountPct > 50) score -= 25;
  else if (e.top10AccountPct > 25) score -= 15;
  if (!lpKnown || lp.some((p) => p.lockedPct! < 95)) score -= 20;
  if (!e.rug) score -= 20;
  if (e.extensions.length) score -= 15;
  if (e.rug?.risks?.some((r) => r.level === 'danger')) score -= 30;
  if (e.rug?.rugged) score = 0;
  score = Math.max(0, score);
  return {
    score,
    badge: incomplete
      ? 'Unknown'
      : score >= 80
        ? 'Lower risk'
        : score >= 50
          ? 'Caution'
          : 'High risk',
    incomplete,
    mintAuthority: e.mintAuthority,
    freezeAuthority: e.freezeAuthority,
    extensions: e.extensions,
    top10AccountPct: e.top10AccountPct,
    concentrationBasis:
      'Top 10 SPL token accounts / total supply, including pool vaults; not distinct beneficial holders',
    holders: numberOrNull(e.rug?.totalHolders),
    holderSource: 'RugCheck',
    top10Holders: e.rug?.topHolders?.slice(0, 10) ?? null,
    lpStatus: lpKnown
      ? lp.every((p) => p.lockedPct! >= 95)
        ? 'Reported locked'
        : 'Unlocked or partly locked'
      : 'Unknown',
    lp,
    rugcheck: e.rug
      ? {
          score: numberOrNull(e.rug.score),
          normalizedRisk: numberOrNull(e.rug.score_normalised),
          rugged: e.rug.rugged ?? null,
          risks: e.rug.risks ?? [],
        }
      : null,
    warning:
      'Heuristic only. LP locks are provider-reported, pool-specific and can expire. Token extensions need independent review. No score guarantees safety.',
  };
}
export function safety(mint: string) {
  const key = mintKey(mint);
  return cached(`safety:${mint}`, 30_000, async () => {
    const conn = await connection();
    const [info, largest, report] = await Promise.all([
      conn.getAccountInfo(key, 'confirmed'),
      conn.getTokenLargestAccounts(key, 'confirmed').catch(() => null),
      rugcheck(mint).catch(() => null),
    ]);
    if (!info || ![TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID].some((p) => p.equals(info.owner)))
      throw new Error('Mint account unavailable');
    const state = unpackMint(key, info, info.owner);
    const top = largest?.value.slice(0, 10).reduce((sum, a) => sum + BigInt(a.amount), 0n);
    const pct =
      top !== undefined && state.supply > 0n
        ? Number((top * 1_000_000n) / state.supply) / 10_000
        : null;
    const result = {
      mint,
      observedAt: new Date().toISOString(),
      tokenProgram: info.owner.toBase58(),
      decimals: state.decimals,
      supplyRaw: state.supply.toString(),
      ...scoreSafety({
        mintAuthority: state.mintAuthority?.toBase58() ?? null,
        freezeAuthority: state.freezeAuthority?.toBase58() ?? null,
        top10AccountPct: pct,
        extensions: getExtensionTypes(state.tlvData),
        rug: report,
      }),
    };
    if (known.size >= 200) known.delete(known.keys().next().value!);
    known.set(mint, { badge: result.badge, score: result.score, expires: Date.now() + 30_000 });
    return result;
  });
}
