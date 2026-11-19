/**
 * World (world.xyz) on Solana mainnet: chain-only reads of program
 * prediCtPZCttYMvm2W3PtxmMxLmT1dtN7riU6Cxh6tM.
 *
 * World publishes no IDL, SDK or public integrator API (docs.world.xyz redirects to a login;
 * the app's markets/aggregator proxies answer 403 to other origins). Its trades are fills that a
 * World/DFlow-side co-signer (LanderCPY8…) signs alongside the user, so an owner-only unsigned
 * buy/sell cannot be built here. Only fields verified on chain are decoded; see
 * docs/v2/PREDICT-VENUES.md for the evidence.
 */
import { PublicKey, type Connection, type ParsedAccountData } from '@solana/web3.js';
import { TOKEN_2022_PROGRAM_ID } from '@solana/spl-token';
import bs58 from 'bs58';
import { mainnetConnection, withScanConnection } from '../perps/shared.js';
import { PredictionError, address, walletKey } from './shared.js';
import { keptRead } from './keptRead.js';

export const PROGRAM = new PublicKey('prediCtPZCttYMvm2W3PtxmMxLmT1dtN7riU6Cxh6tM');
/** Phantom's CASH stablecoin, Token-2022, 6 decimals; World's only settlement asset. */
export const CASH = new PublicKey('CASHx9KJUStyftLFWGvEVf59SGeG9sh5FfcnZMVPCASH');
/** Second signer on every observed World fill (Nov 13, 2026); never held or reproduced here. */
export const FILL_COSIGNER = 'LanderCPY8SMqLtqft8QHJSWe1efUTo8BSsqyGM6jXA';
/** Anchor discriminator sha256("account:Market")[..8]; every Market account is 320 bytes. */
export const MARKET_DISCRIMINATOR = Buffer.from('dbbed53700e3c69a', 'hex');
export const MARKET_SIZE = 320;
export const DECIMALS = 6;

export const blocked = {
  prices:
    'BLOCKED: World prices are quotes from its own fill service; no public price API or on-chain price field exists',
  trade:
    'BLOCKED: World fills need a World/DFlow co-signer (LanderCPY8…) and World publishes no public order API; an owner-only unsigned buy/sell cannot be built',
  claim:
    'BLOCKED: World redeems winning tokens itself (operator instruction redeem_outcome_for_user); there is no user claim transaction',
} as const;

export type WorldMarket = {
  market: string;
  authority: string;
  collateralMint: string;
  yesMint: string;
  noMint: string;
  vault: string;
};

/**
 * Offsets verified against live accounts: the YES/NO mints' Token-2022 metadata names end in
 * "(Yes)"/"(No)", both mints' mint authority is the market, and the vault is a CASH account the
 * market owns. Later bytes (timing, outcome) vary by market kind and are not decoded.
 */
export function decodeMarket(pubkey: PublicKey | string, data: Uint8Array): WorldMarket {
  const bytes = Buffer.from(data);
  if (bytes.length !== MARKET_SIZE || !bytes.subarray(0, 8).equals(MARKET_DISCRIMINATOR))
    throw new PredictionError('Not a World market account');
  const key = (offset: number) => new PublicKey(bytes.subarray(offset, offset + 32)).toBase58();
  const market = {
    market: typeof pubkey === 'string' ? pubkey : pubkey.toBase58(),
    authority: key(8),
    collateralMint: key(40),
    yesMint: key(72),
    noMint: key(104),
    vault: key(136),
  };
  if (market.collateralMint !== CASH.toBase58())
    throw new PredictionError('World market does not settle in CASH');
  return market;
}

/** Raw u64 token units (6 decimals) to a decimal string; no floating point. */
export function units(raw: bigint): string {
  const whole = raw / 1_000_000n,
    fraction = (raw % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : String(whole);
}

/** Token-2022 base layout: amount is the u64 at byte 64 of a token account. */
export function tokenAmount(data: Uint8Array): bigint {
  if (data.length < 72) throw new PredictionError('Token account data too short');
  return Buffer.from(data).readBigUInt64LE(64);
}

type Scan = {
  at: number;
  rows: WorldMarket[];
  byMint: Map<string, { market: WorldMarket; side: 'yes' | 'no' }>;
};
let scan: Promise<Scan> | undefined;
let scannedAt = 0;
async function index(): Promise<Scan> {
  if (scan && Date.now() - scannedAt < 60_000) return scan;
  scannedAt = Date.now();
  scan = withScanConnection('WORLD_RPC', (connection) =>
    connection.getProgramAccounts(PROGRAM, {
      commitment: 'confirmed',
      filters: [
        { dataSize: MARKET_SIZE },
        { memcmp: { offset: 0, bytes: bs58.encode(MARKET_DISCRIMINATOR) } },
      ],
    }),
  ).then((accounts) => {
    const rows = accounts.flatMap(({ pubkey, account }) => {
      try {
        return [decodeMarket(pubkey, account.data)];
      } catch {
        return [];
      }
    });
    const byMint = new Map<string, { market: WorldMarket; side: 'yes' | 'no' }>();
    for (const m of rows) {
      byMint.set(m.yesMint, { market: m, side: 'yes' });
      byMint.set(m.noMint, { market: m, side: 'no' });
    }
    return { at: Date.now(), rows, byMint };
  });
  scan.catch(() => {
    scan = undefined;
  });
  return scan;
}

/**
 * 100-key batches, sequential. The open-interest sweep reads ~60 batches; a throttled RPC
 * (HTTP 429, e.g. the public endpoint) is backed off and retried a bounded number of times,
 * then the read fails loudly.
 */
async function chunked<T>(keys: PublicKey[], read: (part: PublicKey[]) => Promise<T[]>) {
  const out: T[] = [];
  for (let i = 0; i < keys.length; i += 100) {
    for (let attempt = 0; ; attempt++) {
      try {
        out.push(...(await read(keys.slice(i, i + 100))));
        break;
      } catch (e) {
        if (attempt >= 5 || !/429|rate limit/i.test(String((e as Error)?.message)))
          throw new PredictionError('World account reads unavailable (RPC throttled or down)', 502);
        await new Promise((r) => setTimeout(r, 1500 * 2 ** attempt));
      }
    }
  }
  return out;
}
type Vault = { owner: string; amount: bigint } | null;
/**
 * Token account bytes 32..72 hold the owner and the u64 amount. A standalone market owns its
 * vault; the outcome markets of one event (e.g. Greece / Netherlands / Draw) share a vault
 * owned by a separate World event account, so the owner is the event id.
 */
async function vaults(connection: Connection, rows: WorldMarket[]): Promise<Vault[]> {
  const infos = await chunked(
    rows.map((m) => new PublicKey(m.vault)),
    async (part) =>
      await connection.getMultipleAccountsInfo(part, {
        commitment: 'confirmed',
        dataSlice: { offset: 32, length: 40 },
      }),
  );
  return infos.map((info) => (info && info.data.length === 40 ? vaultSlice(info.data) : null));
}
export function vaultSlice(data: Uint8Array): { owner: string; amount: bigint } {
  const bytes = Buffer.from(data);
  return {
    owner: new PublicKey(bytes.subarray(0, 32)).toBase58(),
    amount: bytes.readBigUInt64LE(32),
  };
}
type Metadata = {
  name: string;
  symbol: string;
  uri: string;
  supplyRaw: string;
  mintAuthority: string | null;
};
async function metadata(connection: Connection, mints: string[]) {
  const infos = await chunked(
    mints.map((m) => new PublicKey(m)),
    async (part) =>
      (await connection.getMultipleParsedAccounts(part, { commitment: 'confirmed' })).value,
  );
  return infos.map((info): Metadata | null => {
    const parsed = (info?.data as ParsedAccountData | undefined)?.parsed as
      | {
          info?: {
            supply?: string;
            mintAuthority?: string | null;
            extensions?: {
              extension: string;
              state?: { name?: string; symbol?: string; uri?: string };
            }[];
          };
        }
      | undefined;
    if (!info || !info.owner.equals(TOKEN_2022_PROGRAM_ID) || !parsed?.info) return null;
    const meta = parsed.info.extensions?.find((e) => e.extension === 'tokenMetadata')?.state;
    return {
      name: meta?.name ?? '',
      symbol: meta?.symbol ?? '',
      uri: meta?.uri ?? '',
      supplyRaw: parsed.info.supply ?? '0',
      mintAuthority: parsed.info.mintAuthority ?? null,
    };
  });
}

/**
 * Token metadata for a list page, remembered per mint for 15 minutes (2026-11-19). A list shows only each outcome
 * token's name and symbol, which do not change, and reading them on every request put one more call on the public RPC
 * per list: under the 100-user load test that read was what still held `/predict/markets` at its 6 s deadline once
 * the ranking was served from its last result. Market pages keep reading metadata fresh (`metadata`).
 */
const LIST_METADATA_MS = 15 * 60_000;
const listMeta = new Map<string, { at: number; value: Metadata | null }>();
async function listMetadata(connection: Connection, mints: string[]): Promise<(Metadata | null)[]> {
  const now = Date.now();
  const missing = [...new Set(mints.filter((m) => !(now - (listMeta.get(m)?.at ?? -Infinity) < LIST_METADATA_MS)))];
  if (missing.length) {
    const read = await metadata(connection, missing);
    missing.forEach((mint, i) => listMeta.set(mint, { at: now, value: read[i] ?? null }));
    if (listMeta.size > 5_000) for (const [k, v] of listMeta) if (now - v.at >= LIST_METADATA_MS) listMeta.delete(k);
  }
  return mints.map((m) => listMeta.get(m)?.value ?? null);
}

function describe(m: WorldMarket, yes: Metadata | null, no: Metadata | null, vault: Vault) {
  return {
    venue: 'world' as const,
    market: m.market,
    // Standalone markets own their vault; an event's outcome markets share one.
    event: vault ? vault.owner : null,
    eventShared: vault ? vault.owner !== m.market : null,
    // The YES token name is the outcome label, e.g. "Above 5.5% (Yes)"; the question is in
    // the description that the on-chain metadata URI points to (market detail).
    title: yes?.name.replace(/ \(Yes\)$/, '') ?? null,
    yesName: yes?.name ?? null,
    noName: no?.name ?? null,
    symbol: yes?.symbol.replace(/-Y$/, '') ?? null,
    category: null,
    collateralMint: m.collateralMint,
    collateral: 'CASH',
    yesMint: m.yesMint,
    noMint: m.noMint,
    vault: m.vault,
    operator: m.authority,
    // Every complete YES+NO set is backed 1:1 by CASH in the vault, which is per event
    // when the event has several outcome markets.
    lockedCashRaw: vault?.amount.toString() ?? null,
    lockedCash: vault == null ? null : units(vault.amount),
    yesCents: null,
    noCents: null,
    pricing: blocked.prices,
    tradable: false,
    tradeBlocked: blocked.trade,
    resolution: null,
    resolutionNote:
      'Outcome bytes are not decoded (no published IDL). Resolution is Chainlink-driven by World and paid out by World itself.',
    cluster: 'mainnet-beta' as const,
    observedAt: new Date().toISOString(),
  };
}

type Ranked = { m: WorldMarket; vault: Vault }[];
/** Order by CASH locked in each market (open interest), the only size signal on chain. */
export function rank(rows: WorldMarket[], balances: Vault[]): Ranked {
  return rows
    .map((m, i) => ({ m, vault: balances[i] ?? null }))
    .sort((a, b) => {
      const x = a.vault?.amount ?? -1n,
        y = b.vault?.amount ?? -1n;
      return y > x ? 1 : y < x ? -1 : a.m.market.localeCompare(b.m.market);
    });
}
/**
 * The ranking (a program scan, then ~60 sequential 100-key vault reads with 429 backoff), served from its last result
 * while the next one runs (2026-11-19), as Triad's list is (`keptRead`). It expired every 60 s and the next person
 * waited the whole sweep: 17 s on an idle public RPC, and up to two minutes once it throttled under the 100-user load
 * test (docs/v2/LOAD-TEST-2026-11-19.md). A market's own page still reads its accounts fresh.
 */
const ranking = keptRead(
  async () => {
    const connection = await mainnetConnection('WORLD_RPC');
    const { rows } = await index();
    return { rows, ranked: rank(rows, await vaults(connection, rows)) };
  },
  { fresh: 60_000, usable: 15 * 60_000 },
);
async function rankedMarkets(): Promise<{ rows: WorldMarket[]; ranked: Ranked }> {
  return ranking.get();
}

export async function markets(input: { start?: number; end?: number } = {}) {
  const start = input.start ?? 0,
    end = input.end ?? 20;
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end <= start ||
    end - start > 100
  )
    throw new PredictionError('Page must contain 1–100 markets');
  const connection = await mainnetConnection('WORLD_RPC');
  const { rows, ranked } = await rankedMarkets();
  const page = ranked.slice(start, end);
  const meta = await listMetadata(
    connection,
    page.flatMap(({ m }) => [m.yesMint, m.noMint]),
  );
  return {
    data: page.map(({ m, vault }, i) =>
      describe(m, meta[2 * i] ?? null, meta[2 * i + 1] ?? null, vault),
    ),
    pagination: { start, end, total: rows.length, order: 'lockedCash desc' },
  };
}

/** Markets grouped by the World account that owns their shared CASH vault. */
export async function events(input: { start?: number; end?: number } = {}) {
  const page = await markets(input);
  const grouped = new Map<string, typeof page.data>();
  for (const m of page.data)
    grouped.set(m.event ?? m.market, [...(grouped.get(m.event ?? m.market) ?? []), m]);
  return {
    data: [...grouped].map(([eventId, list]) => ({
      venue: 'world' as const,
      eventId,
      title: list.length === 1 ? list[0]!.title : list.map((m) => m.title).join(' / '),
      category: null,
      markets: list,
    })),
    pagination: page.pagination,
  };
}

export async function event(id: string) {
  address(id);
  const connection = await mainnetConnection('WORLD_RPC');
  const { ranked } = await rankedMarkets();
  const rows = ranked.filter(({ vault }) => vault?.owner === id).slice(0, 50);
  if (!rows.length) throw new PredictionError('World event not found');
  const meta = await metadata(
    connection,
    rows.flatMap(({ m }) => [m.yesMint, m.noMint]),
  );
  const markets = rows.map(({ m, vault }, i) =>
    describe(m, meta[2 * i] ?? null, meta[2 * i + 1] ?? null, vault),
  );
  return {
    venue: 'world' as const,
    eventId: id,
    title: markets.length === 1 ? markets[0]!.title : markets.map((m) => m.title).join(' / '),
    category: null,
    markets,
  };
}

export async function market(id: string) {
  const pubkey = address(id);
  const connection = await mainnetConnection('WORLD_RPC');
  const info = await connection.getAccountInfo(pubkey, 'confirmed');
  if (!info || !info.owner.equals(PROGRAM))
    throw new PredictionError('World market not found or not program-owned');
  const m = decodeMarket(pubkey, info.data);
  const [[yes, no], [vault]] = await Promise.all([
    metadata(connection, [m.yesMint, m.noMint]),
    vaults(connection, [m]),
  ]);
  if (yes?.mintAuthority !== m.market || no?.mintAuthority !== m.market)
    throw new PredictionError('World market mints are not controlled by the market', 502);
  // The URI is written into the mint's on-chain metadata by World (m.world.xyz/<mint>).
  let description: string | null = null;
  if (yes?.uri.startsWith('https://m.world.xyz/')) {
    try {
      const r = await fetch(yes.uri, { signal: AbortSignal.timeout(10_000) });
      if (r.ok)
        description =
          (((await r.json()) as { description?: unknown }).description as string) ?? null;
    } catch {
      description = null;
    }
  }
  return {
    ...describe(m, yes ?? null, no ?? null, vault ?? null),
    description: typeof description === 'string' ? description : null,
    metadataUri: yes?.uri ?? null,
    yesSupplyRaw: yes?.supplyRaw ?? null,
    noSupplyRaw: no?.supplyRaw ?? null,
  };
}

export async function positions(owner: string) {
  const wallet = address(walletKey(owner, 'WORLD_TEST_OWNER'));
  const [{ byMint }, connection] = await Promise.all([index(), mainnetConnection('WORLD_RPC')]);
  const tokens = await connection.getParsedTokenAccountsByOwner(
    wallet,
    { programId: TOKEN_2022_PROGRAM_ID },
    'confirmed',
  );
  const held = new Map<string, bigint>();
  for (const row of tokens.value) {
    const t = row.account.data.parsed.info as { mint: string; tokenAmount: { amount: string } };
    if (byMint.has(t.mint))
      held.set(t.mint, (held.get(t.mint) ?? 0n) + BigInt(t.tokenAmount.amount));
  }
  const cash = tokens.value
    .map((row) => row.account.data.parsed.info as { mint: string; tokenAmount: { amount: string } })
    .filter((t) => t.mint === CASH.toBase58())
    .reduce((sum, t) => sum + BigInt(t.tokenAmount.amount), 0n);
  const mints = [...held].filter(([, raw]) => raw > 0n);
  const meta = await metadata(
    connection,
    mints.map(([mint]) => mint),
  );
  return {
    owner: wallet.toBase58(),
    cashRaw: cash.toString(),
    cash: units(cash),
    data: mints.map(([mint, raw], i) => {
      const { market: m, side } = byMint.get(mint)!;
      return {
        venue: 'world' as const,
        market: m.market,
        side,
        mint,
        name: meta[i]?.name ?? null,
        sharesRaw: raw.toString(),
        shares: units(raw),
        // Each winning share redeems for 1 CASH; no cost basis or mark is invented.
        maxPayoutCash: units(raw),
        valueCents: null,
      };
    }),
  };
}

export function refuse(kind: keyof typeof blocked): never {
  throw new PredictionError(blocked[kind], 409);
}
