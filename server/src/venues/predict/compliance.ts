import { createHmac, timingSafeEqual } from 'node:crypto';
import { PredictionError } from './shared.js';
import { getClusterConfig } from '../../solana/clusters.js';

export type Venue = 'jupiter' | 'pmamm' | 'triad' | 'world';
// API docs plus the Terms incorporated by the API license. "Republic of China"
// in the published terms maps to TW; preserve that wording in the notice.
export const jupiterBlockedRegions = [
  'US',
  'KR',
  'TW',
  'SG',
  'MM',
  'CI',
  'CU',
  'UA-43',
  'UA-40',
  'CD',
  'IR',
  'IQ',
  'LY',
  'ML',
  'NI',
  'KP',
  'SO',
  'SD',
  'SY',
  'YE',
  'ZW',
];
export const notices = {
  jupiter: {
    label: 'Jupiter Prediction API',
    providers: ['polymarket', 'kalshi', 'bisonfi'],
    blockedCountries: jupiterBlockedRegions,
    source: 'https://developers.jup.ag/docs/prediction#geographical-restrictions',
    terms: 'https://developers.jup.ag/docs/legal/sdk-api-license-agreement',
    eligibilitySource: 'https://developers.jup.ag/docs/legal/terms-of-use#1-eligibility',
    text: 'US/South Korea IPs are restricted. Incorporated terms also prohibit specified localities (including the published wording Republic of China), restricted residents and sanctioned parties. No VPN circumvention. Use must be lawful; KYC/AML information may be requested. Accepting eligibility represents lawful use, no sanctions designation and no prohibited residency. Forecast settles automatically; other winning contracts pay $1 with no claim fee.',
  },
  pmamm: {
    label: 'pm-AMM by PREDICT',
    providers: ['pmamm'],
    blockedCountries: [],
    source: 'https://predict-pm-amm.dev/#7-limitations',
    terms: 'https://predict-pm-amm.dev/',
    text: 'No country restriction list is published in the pm-AMM deployment/SDK documentation. This is not a determination of local eligibility. Real-money proof of concept: centralized resolution, single-key upgrades, no third-party audit, and multi-outcome price drift.',
  },
  triad: {
    label: 'Triad Markets',
    providers: ['triad'],
    blockedCountries: [],
    source: 'https://www.npmjs.com/package/@triadxyz/triad-protocol',
    terms: 'https://www.triadmarkets.app',
    text: 'No country restriction list is published in the Triad SDK or app we could read; this is not a determination of local eligibility. Thin books: a few dollars of resting liquidity per side. Markets are created and resolved by Triad’s authority; trades and payouts settle into a Triad predictor balance that the owner withdraws. Upgradeable program.',
  },
  world: {
    label: 'World (world.xyz)',
    providers: ['world'],
    blockedCountries: [],
    source: 'https://substreams.dev/packages/world-predict/latest',
    terms: 'https://world.xyz/terms',
    text: 'Read-only: XORR reads World’s public Solana accounts. World quotes and co-signs every fill itself and publishes no public trading API, so XORR cannot price or trade World markets. World runs its own jurisdiction check in its app; outcome tokens carry a permanent delegate held by each market.',
  },
};

/** Edge geolocates the caller, strips inbound x-xorr-region-* headers and signs
 * COUNTRY.TIMESTAMP. Never accept a body/query country or an unsigned proxy header.
 * Secret is read only at verification time; it is never returned or logged. */
export function verifiedCountry(headers: Headers, now = Date.now()): string | undefined {
  const secret = process.env.PREDICT_REGION_SECRET;
  const country = headers.get('x-xorr-region-country') ?? '';
  const timestamp = headers.get('x-xorr-region-timestamp') ?? '';
  const signature = headers.get('x-xorr-region-signature') ?? '';
  if (
    !secret ||
    !/^[A-Z]{2}(?:-[A-Z0-9]{1,3})?$/.test(country) ||
    ['XX', 'ZZ'].includes(country) ||
    !/^\d{10}$/.test(timestamp) ||
    Math.abs(now / 1000 - Number(timestamp)) > 60 ||
    !/^[a-f0-9]{64}$/.test(signature)
  )
    return undefined;
  const expected = createHmac('sha256', secret).update(`${country}.${timestamp}`).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex')) ? country : undefined;
}
/**
 * Countries whose own law bans real-money prediction markets, refused at every venue XORR routes to, not only where a
 * venue's terms say so (2026-11-22). `XORR_PREDICT_BLOCKED_COUNTRIES` (comma-separated ISO codes) adds more without a
 * deploy. Reading positions and claiming winnings stay open everywhere (`routes/predict.ts`), so nobody's money is
 * trapped by a block.
 */
export const lawBlockedRegions: Readonly<Record<string, string>> = {
  IN: 'India bans real-money online games, prediction markets included (Promotion and Regulation of Online Gaming Act, 2025, in force since May 1, 2026).',
};

export function lawBlock(country: string | undefined, env: NodeJS.ProcessEnv = process.env): string | null {
  if (!country) return null;
  const base = country.split('-')[0]!;
  if (lawBlockedRegions[base]) return lawBlockedRegions[base]!;
  const extra = (env.XORR_PREDICT_BLOCKED_COUNTRIES ?? '')
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
  return extra.includes(base) || extra.includes(country) ? 'Prediction markets are not offered in this region.' : null;
}

/** On real money every venue needs a verified region, not only Jupiter: an unknown caller could be anywhere. */
export function regionRequired(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.XORR_PREDICT_REQUIRE_REGION === '1') return true;
  try {
    return getClusterConfig().money === 'real';
  } catch {
    return true;
  }
}

/** Opening anything new at a venue: the law first, then a known region on real money, then the venue's own terms. */
export function gate(venue: Venue, country?: string) {
  const law = lawBlock(country);
  if (law) throw new PredictionError(`Prediction markets are unavailable in your region. ${law}`, 451);
  if (venue !== 'jupiter') {
    if (!country && regionRequired())
      throw new PredictionError('Verified caller region required; Setup required: PREDICT_REGION_SECRET and geolocating edge', 451);
    return;
  }
  venueTermsGate(venue, country);
}

/** A venue's own published restrictions only (Jupiter's list), for reads that must stay open where the law blocks. */
export function venueTermsGate(venue: Venue, country?: string) {
  if (venue !== 'jupiter') return;
  if (!country)
    throw new PredictionError(
      'Verified caller region required; Setup required: PREDICT_REGION_SECRET and geolocating edge',
      451,
    );
  if (country === 'UA')
    throw new PredictionError(
      'Verified Ukraine subdivision required for Crimea/Sevastopol restrictions',
      451,
    );
  if (
    jupiterBlockedRegions.includes(country) ||
    jupiterBlockedRegions.includes(country.split('-')[0]!)
  )
    throw new PredictionError('Jupiter Prediction is unavailable in this region', 451);
}
