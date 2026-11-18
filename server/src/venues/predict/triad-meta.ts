/**
 * Triad Markets' own listing data (2026-11-18): each market's and pool's image, category, side names and trending tag.
 *
 * The chain carries prices, volume, pools and end times (`triad.ts` reads those), but not the art or the category a
 * person browses by. Triad's public app API (`/market?customerId=7`, the list its own app renders; see
 * docs/v2/PREDICT-VENUES.md) carries them. Only those labels are taken from it: every price and volume shown stays the
 * chain's.
 *
 * The list answers the top pools and single markets (20 rows, about 108 markets on 2026-11-18). A market it leaves out
 * has no image here and the app draws its monogram instead; nothing is guessed from an id. A slow or failed read costs
 * the labels, never the market rows.
 */
import { API } from './triad.js';
import { keptRead } from './keptRead.js';

type ApiCategory = { name?: string | null } | null;
type ApiMarket = {
  id?: string | number;
  image?: string | null;
  category?: ApiCategory;
  yesSideName?: string | null;
  noSideName?: string | null;
  tags?: { slug?: string | null }[] | null;
  isTrending?: boolean | null;
};
type ApiRow = ApiMarket & { type?: string | null; markets?: ApiMarket[] | null };

export type TriadMeta = {
  image: string | null;
  /** One of XORR's browse categories, from Triad's own category name. */
  category: string | null;
  /** Triad names the sides of some binary markets ("Bitcoin" / "Ibovespa"); null keeps Yes / No. */
  yesLabel: string | null;
  noLabel: string | null;
  trending: boolean;
};
export type TriadMetaIndex = { markets: Map<string, TriadMeta>; pools: Map<string, TriadMeta> };

const TTL_MS = 5 * 60_000;
/** Triad's list took 4.2s on 2026-11-18; image checks are single HEADs and get less. */
const TIMEOUT_MS = 10_000;
const IMAGE_TIMEOUT_MS = 4_000;
/** Triad's own image bucket; anything else is dropped rather than shown in the app. */
const IMAGE_HOST = /^https:\/\/triad-bucket\.nyc3(\.cdn)?\.digitaloceanspaces\.com\//;

/** Triad's category names, as XORR's browse categories (`shared.ts` `categories`). */
const CATEGORY: Record<string, string> = {
  POLITICS: 'politics',
  DEFI: 'crypto',
  CRYPTO: 'crypto',
  SPORTS: 'sports',
  SOCIAL: 'culture',
  CULTURE: 'culture',
  ENTERTAINMENT: 'culture',
  ECONOMY: 'economics',
  ECONOMICS: 'economics',
  TECH: 'tech',
  ESPORTS: 'esports',
};

const label = (v: string | null | undefined) => {
  const t = (v ?? '').trim();
  // Yes and No in the languages Triad lists in (its app is Brazil-focused: "Sim" / "Não") are the plain sides.
  return t && !/^(yes|no|sim|n[ãa]o|s[ií])$/i.test(t) ? t.slice(0, 40) : null;
};

export function describeMeta(m: ApiMarket): TriadMeta {
  const image = typeof m.image === 'string' && IMAGE_HOST.test(m.image) ? m.image : null;
  const raw = m.category?.name?.trim().toUpperCase() ?? '';
  const yes = label(m.yesSideName),
    no = label(m.noSideName);
  return {
    image,
    category: CATEGORY[raw] ?? null,
    // Both or neither: one named side beside a bare "No" would read as a different question.
    yesLabel: yes && no ? yes : null,
    noLabel: yes && no ? no : null,
    trending: !!m.isTrending || !!m.tags?.some((t) => t.slug === 'trending'),
  };
}

/** Index one answer of `/market?customerId=7`: pools under their id, their markets and single markets under theirs. */
export function indexMeta(rows: readonly ApiRow[]): TriadMetaIndex {
  const markets = new Map<string, TriadMeta>(),
    pools = new Map<string, TriadMeta>();
  for (const row of rows) {
    if (row.id == null) continue;
    const meta = describeMeta(row);
    if (row.type === 'POOL') pools.set(String(row.id), meta);
    for (const m of row.markets ?? []) {
      if (m.id == null) continue;
      const own = describeMeta(m);
      // A pool's outcome takes the pool's category when it has none of its own.
      markets.set(String(m.id), { ...own, category: own.category ?? meta.category });
    }
    if (row.type !== 'POOL' && !markets.has(String(row.id))) markets.set(String(row.id), meta);
  }
  return { markets, pools };
}

/**
 * Each image URL's last check: Triad's API names images in a bucket that answered `NoSuchBucket` for every one of them
 * on 2026-11-18 (its own site shows them broken too), so an image is passed on only after it has loaded here once.
 */
const imageChecks = new Map<string, { ok: boolean; at: number }>();
const IMAGE_CHECK_MS = 60 * 60_000;

async function imageLoads(url: string, fetcher: typeof fetch): Promise<boolean> {
  const hit = imageChecks.get(url);
  if (hit && Date.now() - hit.at < IMAGE_CHECK_MS) return hit.ok;
  let ok = false;
  try {
    const res = await fetcher(url, { method: 'HEAD', signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS) });
    ok = res.ok && (res.headers.get('content-type') ?? '').startsWith('image/');
  } catch {
    ok = false;
  }
  imageChecks.set(url, { ok, at: Date.now() });
  return ok;
}

/** The index with every image that does not load dropped, eight checks at a time. */
export async function keepLoadingImages(index: TriadMetaIndex, fetcher: typeof fetch = fetch): Promise<TriadMetaIndex> {
  const all = [...index.markets.values(), ...index.pools.values()];
  const urls = [...new Set(all.map((m) => m.image).filter((u): u is string => !!u))];
  const loads = new Map<string, boolean>();
  for (let i = 0; i < urls.length; i += 8) {
    const batch = urls.slice(i, i + 8);
    const results = await Promise.all(batch.map((u) => imageLoads(u, fetcher)));
    batch.forEach((u, j) => loads.set(u, results[j]!));
  }
  const keep = (m: TriadMeta): TriadMeta => (m.image && loads.get(m.image) ? m : { ...m, image: null });
  return {
    markets: new Map([...index.markets].map(([k, v]) => [k, keep(v)])),
    pools: new Map([...index.pools].map(([k, v]) => [k, keep(v)])),
  };
}

let lastError: string | null = null;
const EMPTY = (): TriadMetaIndex => ({ markets: new Map(), pools: new Map() });

async function readMeta(fetcher: typeof fetch): Promise<TriadMetaIndex> {
  try {
    const res = await fetcher(`${API}/market?customerId=7`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`Triad API HTTP ${res.status}`);
    const body = (await res.json()) as unknown;
    if (!Array.isArray(body)) throw new Error('Triad API answered something other than a list');
    lastError = null;
    return await keepLoadingImages(indexMeta(body as ApiRow[]), fetcher);
  } catch (e) {
    lastError = e instanceof Error ? e.message : String(e);
    throw e;
  }
}

/**
 * Triad's labels: refreshed every five minutes behind the last good answer, which serves for up to a day
 * (`keptRead`), so a slow or failed Triad API never blanks the categories and images a list already showed.
 */
const labels = keptRead(() => readMeta(fetch), { fresh: TTL_MS, usable: 24 * 60 * 60_000 });

/** Triad's labels; empty only when its API has not answered once since the server started. */
export async function triadMeta(fetcher?: typeof fetch): Promise<TriadMetaIndex> {
  if (fetcher) return readMeta(fetcher).catch(EMPTY);
  return labels.get().catch(EMPTY);
}
/** Starts the first read at boot. */
export const warmTriadMeta = () => labels.warm();

export const triadMetaError = () => lastError;
