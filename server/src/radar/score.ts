// MIT · Copyright (c) 2026 Nivesh Gajengi
/**
 * Radar's judgement of one token, from CoinGecko figures only (2026-12-05).
 *
 * Pure arithmetic, so the reasons a token ranks where it does are testable and the same on every screen. Each signal
 * adds points and says why in plain words; each risk takes points away and is shown as a flag. Nothing here guesses a
 * missing figure: a signal whose input CoinGecko did not report simply does not fire.
 *
 *   attention  CoinGecko trending rank                     up to 20
 *   momentum   1h and 24h change, rising but not parabolic up to 25
 *   flow       distinct buyers per seller in the last hour  up to 15
 *   depth      pool liquidity                              up to 15
 *   turnover   24h volume against market cap               up to 10
 *   trend      7-day change                                up to 10
 *   risks      thin pool, sellers leading, already ran, falling knife, unlock overhang, brand-new pool
 */

export type RadarInputs = {
  trendingRank: number | null;
  change1hPct: number | null;
  change24hPct: number | null;
  change7dPct: number | null;
  volume24hUsd: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  liquidityUsd: number | null;
  buyersH1: number | null;
  sellersH1: number | null;
  topPoolCreatedAt: string | null;
};

export type Flag = { code: 'thin' | 'sellers' | 'ran' | 'knife' | 'overhang' | 'new-pool' | 'no-pool'; severe: boolean; text: string };
export type Verdict = 'take' | 'watch' | 'pass' | 'avoid';
export type Judgement = { score: number; verdict: Verdict; reasons: string[]; flags: Flag[]; points: Record<string, number> };

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function usd(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `$${Math.round(n / 1e3)}k`;
  return `$${n.toFixed(0)}`;
}
const pct = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(Math.abs(n) < 10 ? 1 : 0)}%`;

export function judge(x: RadarInputs, now = Date.now()): Judgement {
  const reasons: string[] = [];
  const flags: Flag[] = [];
  const points: Record<string, number> = {};

  if (x.trendingRank != null) {
    points.attention = clamp(22 - 2 * x.trendingRank, 4, 20);
    reasons.push(`No. ${x.trendingRank} on CoinGecko trending`);
  }

  let momentum = 0;
  if (x.change1hPct != null && x.change1hPct > 0) momentum += clamp(x.change1hPct * 1.5, 0, 12);
  if (x.change24hPct != null && x.change24hPct > 0 && x.change24hPct <= 80) momentum += clamp(x.change24hPct / 3, 0, 13);
  if (momentum > 0) {
    points.momentum = Math.round(momentum);
    const parts = [x.change1hPct != null && x.change1hPct > 0 ? `${pct(x.change1hPct)} this hour` : null, x.change24hPct != null && x.change24hPct > 0 ? `${pct(x.change24hPct)} today` : null].filter(Boolean);
    reasons.push(parts.join(', '));
  }

  if (x.buyersH1 != null && x.sellersH1 != null && x.buyersH1 + x.sellersH1 >= 10) {
    const ratio = x.buyersH1 / Math.max(1, x.sellersH1);
    if (ratio >= 1.15) {
      points.flow = Math.round(clamp((ratio - 1) * 20, 3, 15));
      reasons.push(`${ratio.toFixed(1)} buyers per seller this hour`);
    } else if (x.sellersH1 > x.buyersH1 * 1.3) {
      flags.push({ code: 'sellers', severe: false, text: `Sellers lead: ${x.sellersH1} sellers to ${x.buyersH1} buyers this hour` });
      points.flow = -10;
    }
  }

  if (x.liquidityUsd == null) {
    flags.push({ code: 'no-pool', severe: true, text: 'No Solana pool liquidity reported' });
    points.depth = -30;
  } else if (x.liquidityUsd < 100_000) {
    flags.push({ code: 'thin', severe: true, text: `Thin: ${usd(x.liquidityUsd)} of pool liquidity` });
    points.depth = -25;
  } else {
    points.depth = x.liquidityUsd >= 5_000_000 ? 15 : x.liquidityUsd >= 1_000_000 ? 12 : x.liquidityUsd >= 250_000 ? 7 : 3;
    reasons.push(`${usd(x.liquidityUsd)} liquidity on Solana`);
  }

  if (x.volume24hUsd != null && x.marketCapUsd != null && x.marketCapUsd > 0) {
    const turnover = x.volume24hUsd / x.marketCapUsd;
    if (turnover >= 0.1) {
      points.turnover = Math.round(clamp(turnover * 10, 2, 10));
      reasons.push(`trades ${Math.round(turnover * 100)}% of its market cap a day`);
    }
  }

  if (x.change7dPct != null) {
    if (x.change7dPct > 0) {
      points.trend = Math.round(clamp(x.change7dPct / 4, 1, 10));
      reasons.push(`${pct(x.change7dPct)} this week`);
    } else if (x.change7dPct <= -40) {
      flags.push({ code: 'knife', severe: false, text: `Falling: ${pct(x.change7dPct)} this week` });
      points.trend = -10;
    }
  }

  if (x.change24hPct != null && x.change24hPct > 80) {
    flags.push({ code: 'ran', severe: false, text: `Already ran ${pct(x.change24hPct)} today` });
    points.chase = -10;
  }

  if (x.fdvUsd != null && x.marketCapUsd != null && x.marketCapUsd > 0 && x.fdvUsd / x.marketCapUsd >= 2) {
    flags.push({ code: 'overhang', severe: false, text: `FDV is ${(x.fdvUsd / x.marketCapUsd).toFixed(1)}× market cap: supply still to unlock` });
    points.overhang = -8;
  }

  if (x.topPoolCreatedAt) {
    const ageH = (now - Date.parse(x.topPoolCreatedAt)) / 3_600_000;
    if (Number.isFinite(ageH) && ageH >= 0 && ageH < 72) {
      flags.push({ code: 'new-pool', severe: false, text: `Top pool is ${ageH < 24 ? `${Math.max(1, Math.round(ageH))} hours` : `${Math.round(ageH / 24)} day${Math.round(ageH / 24) === 1 ? '' : 's'}`} old` });
      points.age = -8;
    }
  }

  const score = Math.round(clamp(Object.values(points).reduce((a, b) => a + b, 0), 0, 100));
  const severe = flags.some((f) => f.severe);
  const verdict: Verdict = severe ? 'avoid' : score >= 50 && flags.length <= 1 ? 'take' : score >= 30 ? 'watch' : 'pass';
  return { score, verdict, reasons: reasons.filter(Boolean), flags, points };
}

/**
 * The size Radar pitches: what was asked, capped at 0.2% of the token's pool liquidity so the order cannot move a thin
 * market much. Whole dollars, at least $1.
 */
export function pitchSize(askedUsd: number, liquidityUsd: number | null): number {
  const cap = liquidityUsd == null ? 0 : liquidityUsd * 0.002;
  return Math.max(1, Math.floor(Math.min(askedUsd, cap)));
}

/** Lower-case a flag's first letter to sit mid-sentence, leaving acronyms (FDV) alone. */
const mid = (t: string) => (/^[A-Z]{2}/.test(t) ? t : `${t[0]!.toLowerCase()}${t.slice(1)}`);

export function pitchLine(symbol: string, verdict: Verdict, sizeUsd: number, j: Judgement, x?: Pick<RadarInputs, 'change24hPct'>): string {
  const why = j.reasons.slice(0, 3).join(', ');
  if (verdict === 'take') return `Take this trade: buy $${sizeUsd} of ${symbol}. ${why ? `Why: ${why}.` : ''}`.trim();
  if (verdict === 'watch')
    return `Watch ${symbol}: ${why || 'little is moving'}. ${j.flags[0] ? `But ${mid(j.flags[0].text)}.` : `Score ${j.score}; Radar pitches from 50.`}`;
  if (verdict === 'avoid') return `Avoid ${symbol}: ${mid(j.flags.find((f) => f.severe)?.text ?? 'Too risky')}.`;
  const quiet =
    x?.change24hPct != null && x.change24hPct < 0
      ? `down ${Math.abs(x.change24hPct).toFixed(Math.abs(x.change24hPct) < 10 ? 1 : 0)}% today`
      : j.reasons.length
        ? `score ${j.score}; Radar pitches from 50`
        : 'nothing is moving it';
  return `Pass on ${symbol} for now: ${j.flags[0] ? mid(j.flags[0].text) : quiet}.`;
}
