/**
 * Live verification support only (imported by `*.live.test.ts`): finds real, already-funded
 * public mainnet accounts per venue from on-chain reads and the venues' public APIs, and
 * replays a built unsigned transaction with `simulateTransaction` (sigVerify:false,
 * replaceRecentBlockhash:true). Nothing here signs, sends or holds a key.
 */
import { PublicKey, VersionedTransaction } from '@solana/web3.js';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { createHash } from 'node:crypto';
import bs58 from 'bs58';
import { mainnetConnection, withScanConnection } from './shared.js';

const USDC = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
const USDT = new PublicKey('Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB');

export type Replay = {
  slot: number;
  ok: boolean;
  err: unknown;
  unitsConsumed: number | null;
  programs: string[];
  logSummary: string[];
};
/** The task's own replay of the returned bytes, independent of the builder's simulations. */
export async function replay(base64: string): Promise<Replay> {
  const tx = VersionedTransaction.deserialize(Buffer.from(base64, 'base64'));
  const conn = await mainnetConnection();
  const r = await conn.simulateTransaction(tx, {
    sigVerify: false,
    replaceRecentBlockhash: true,
    commitment: 'confirmed',
  });
  const logs = r.value.logs ?? [];
  return {
    slot: r.context.slot,
    ok: r.value.err == null,
    err: r.value.err,
    unitsConsumed: r.value.unitsConsumed ?? null,
    programs: [
      ...new Set(logs.flatMap((l) => /^Program (\w{32,44}) invoke \[1\]$/.exec(l)?.[1] ?? [])),
    ],
    logSummary: logs
      .filter((l) => /Instruction: |Error|failed|insufficient/i.test(l))
      .slice(0, 12)
      .map((l) => l.replace(/^Program log: /, '')),
  };
}

/** Fee payers of recent successful transactions that touched `program`. */
export async function recentSigners(program: PublicKey, limit = 60): Promise<string[]> {
  const scan = await withScanConnection('__XORR_FUNDED_SCAN_RPC', (c) =>
    c.getSignaturesForAddress(program, { limit }),
  );
  return signersOf(scan.filter((s) => !s.err).map((s) => s.signature));
}
export async function signersOf(signatures: string[]): Promise<string[]> {
  const conn = await mainnetConnection();
  const out: string[] = [];
  for (const signature of signatures) {
    try {
      const tx = await conn.getTransaction(signature, {
        maxSupportedTransactionVersion: 0,
        commitment: 'confirmed',
      });
      const payer = tx?.transaction.message.staticAccountKeys[0]?.toBase58();
      if (payer && !out.includes(payer)) out.push(payer);
    } catch {
      // One unreadable transaction does not stop discovery.
    }
  }
  return out;
}
export async function walletBalances(owners: string[]) {
  const conn = await mainnetConnection();
  const keys = owners.map((o) => new PublicKey(o));
  const out = new Map<string, { sol: number; usdc: number; usdt: number }>();
  for (let i = 0; i < keys.length; i += 33) {
    const batch = keys.slice(i, i + 33);
    const accounts = batch.flatMap((k) => [
      k,
      getAssociatedTokenAddressSync(USDC, k, true),
      getAssociatedTokenAddressSync(USDT, k, true),
    ]);
    const infos = await conn.getMultipleAccountsInfo(accounts);
    batch.forEach((k, j) => {
      const [sol, usdc, usdt] = infos.slice(j * 3, j * 3 + 3);
      const amount = (a: typeof sol) =>
        a && a.data.length >= 72 ? Number(Buffer.from(a.data).readBigUInt64LE(64)) / 1e6 : 0;
      out.set(k.toBase58(), {
        sol: (sol?.lamports ?? 0) / 1e9,
        usdc: amount(usdc),
        usdt: amount(usdt),
      });
    });
  }
  return out;
}

/** GMTrade: owners of open positions (scan of `Position` accounts), newest first. */
export async function gmtradeOwners(limit = 200): Promise<string[]> {
  const program = new PublicKey('Gmso1uvJnLbawvw7yezdfCDcPydwW2s2iqG3w6MDucLo');
  const disc = createHash('sha256').update('account:Position').digest().subarray(0, 8);
  const all = await withScanConnection('GMTRADE_RPC', (c) =>
    c.getProgramAccounts(program, {
      dataSlice: { offset: 56, length: 176 },
      filters: [{ memcmp: { offset: 0, bytes: bs58.encode(disc) } }],
    }),
  );
  const rows = all.flatMap(({ account: { data } }) => {
    const d = Buffer.from(data);
    // slice starts at 56: owner 56, increased_at 160, size_in_usd u128 216.
    const size = d.readBigUInt64LE(160) + (d.readBigUInt64LE(168) << 64n);
    if (size === 0n) return [];
    return [
      { owner: new PublicKey(d.subarray(0, 32)).toBase58(), at: Number(d.readBigInt64LE(104)) },
    ];
  });
  rows.sort((a, b) => b.at - a.at);
  return [...new Set(rows.map((r) => r.owner))].slice(0, limit);
}

/** Phoenix: fee payers of recent market-order fills from Phoenix's public fills API. */
export async function phoenixTraders(symbol = 'SOL', limit = 40): Promise<string[]> {
  const { createPhoenixClient } = await import('@ellipsis-labs/rise');
  const client = createPhoenixClient({
    apiUrl: 'https://perp-api.phoenix.trade',
    phoenixEnv: 'prod',
    auth: false,
    ws: false,
    exchangeMetadata: { stream: false, rpc: { enabled: false } },
    timeout: 15000,
    rateLimitRetry: false,
    rateLimitCooldown: false,
  } as Parameters<typeof createPhoenixClient>[0]);
  try {
    const fills = await client.api.trades().getMarketFills(symbol, { limit } as never);
    const sigs = [
      ...new Set(
        fills.data
          .filter((f) => f.instructionType === 'PlaceMarketOrder')
          .map((f) => f.transactionSignature),
      ),
    ];
    return signersOf(sigs);
  } finally {
    client.dispose();
  }
}

/** Adrena: owners of open positions (scan of `Position` accounts), most recently updated first. */
export async function adrenaOwners(limit = 100): Promise<string[]> {
  const program = new PublicKey('13gDzEXCdocbj8iAiqrScGo47NiSuYENGsRqi3SEAwet');
  const disc = Buffer.from([170, 188, 143, 228, 122, 64, 247, 208]);
  const all = await withScanConnection('ADRENA_RPC', (c) =>
    c.getProgramAccounts(program, {
      dataSlice: { offset: 16, length: 160 },
      filters: [{ memcmp: { offset: 0, bytes: bs58.encode(disc) } }],
    }),
  );
  const rows = all.flatMap(({ account: { data } }) => {
    const d = Buffer.from(data);
    // slice starts at 16: owner 16, update_time 152, size_usd 168.
    if (d.readBigUInt64LE(152) === 0n) return [];
    return [
      { owner: new PublicKey(d.subarray(0, 32)).toBase58(), at: Number(d.readBigInt64LE(136)) },
    ];
  });
  rows.sort((a, b) => b.at - a.at);
  return [...new Set(rows.map((r) => r.owner))].slice(0, limit);
}

/** Velocity: authorities of the DLOB's current top makers (public user accounts). */
export async function velocityOwners(marketIndex = 0): Promise<string[]> {
  const users = new Set<string>();
  for (const side of ['bid', 'ask'])
    for (const u of (await (
      await fetch(
        `https://dlob.velocity.exchange/topMakers?marketIndex=${marketIndex}&marketType=perp&side=${side}&limit=10`,
        { signal: AbortSignal.timeout(15_000) },
      )
    ).json()) as unknown[])
      users.add(String(u));
  const conn = await mainnetConnection('VELOCITY_RPC');
  const infos = await conn.getMultipleAccountsInfo([...users].map((u) => new PublicKey(u)));
  const program = new PublicKey('vELoC1audYbSYVRXn1vPaV8Axoa9oU6BYmNGZZBDZ1P');
  // Drift-layout `User`: authority at offset 8.
  return [
    ...new Set(
      infos.flatMap((i) =>
        i && i.owner.equals(program) ? [new PublicKey(i.data.subarray(8, 40)).toBase58()] : [],
      ),
    ),
  ];
}
