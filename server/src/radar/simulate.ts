// MIT · Copyright (c) 2026 Nivesh Gajengi
/**
 * Radar's pitch, run on Solana mainnet without sending it (2026-12-07).
 *
 * Builds the real Jupiter swap transaction for "buy $N of this mint with USDC" and asks a mainnet RPC to simulate it
 * (`simulateTransaction`, signature check off, current blockhash). Nothing is signed or sent, and no funds move. The
 * answer says whether the pitched trade would execute right now, the slot, the compute units and the programs it
 * invoked, and the SHA-256 of the unsigned transaction bytes, the same evidence the perps proofs in docs/proof use.
 *
 * A simulation needs an account that holds the USDC and can pay the fee, so it runs as a PUBLIC wallet read from the
 * chain: a recent Jupiter trader that still holds the USDC and has SOL for fees. It is not XORR's wallet, and the
 * answer names it. `RADAR_SIM_WALLET` pins one public address instead.
 */
import { createHash } from 'node:crypto';
import { CoinGeckoError } from './coingecko.js';

const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const SYSTEM = '11111111111111111111111111111111';
const NAMES_JUP = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
const NAMES: Record<string, string> = {
  JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4: 'Jupiter v6',
  TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA: 'SPL Token',
  TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb: 'Token-2022',
  ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL: 'Associated Token',
  ComputeBudget111111111111111111111111111111: 'Compute Budget',
  [SYSTEM]: 'System',
  '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8': 'Raydium AMM',
  CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: 'Raydium CLMM',
  CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C: 'Raydium CPMM',
  LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo: 'Meteora DLMM',
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: 'Orca Whirlpool',
  pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA: 'Pump AMM',
  '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P': 'pump.fun',
  HADRoNbLovyqhCsocfYQYB7QdfCAAinN9HTePvBCVDQ8: 'Hadron',
  BiSoNHVpsVZW2F7rx2eQ59yQwKxzU5NvBcmKshCSUypi: 'BisonFi',
  dPro1D5wiqnGMH8vMDG23jh35btTHoWdyqXjqkqxe8n: 'Meteora DLMM Pro',
};

const rpcUrl = () => process.env.MAINNET_RPC || process.env.SOLANA_MAINNET_RPC_URL || 'https://api.mainnet-beta.solana.com';

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One JSON-RPC call; the public endpoint's per-method 429 is waited out twice (1.5 s, then 4 s) before it fails. */
async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  for (const wait of [1_500, 4_000, 0]) {
    try {
      return await rpcOnce<T>(method, params);
    } catch (e) {
      if (!wait || !(e instanceof CoinGeckoError) || !/too many|429/i.test(e.message)) throw e;
      await pause(wait);
    }
  }
  throw new CoinGeckoError(`Solana RPC ${method}: rate limited`, 503);
}

async function rpcOnce<T>(method: string, params: unknown[]): Promise<T> {
  let res: Response;
  try {
    res = await fetch(rpcUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new CoinGeckoError(`Solana RPC did not answer ${method}`, 503);
  }
  const j = (await res.json().catch(() => ({}))) as { result?: T; error?: { message?: string } };
  if (j.error || j.result === undefined) throw new CoinGeckoError(`Solana RPC ${method}: ${j.error?.message ?? `HTTP ${res.status}`}`, 502);
  return j.result;
}

type TokenBalance = { mint: string; owner?: string; uiTokenAmount: { uiAmount: number | null } };
type Tx = { transaction: { message: { accountKeys: { pubkey: string; signer: boolean }[] } }; meta: { err: unknown; postTokenBalances?: TokenBalance[] } | null };

/** The wallet's USDC right now, across its token accounts; 0 when the RPC does not answer. */
async function usdcOf(wallet: string): Promise<number> {
  const held = await rpc<{ value: { account: { data: { parsed: { info: { tokenAmount: { uiAmount: number | null } } } } } }[] }>(
    'getTokenAccountsByOwner', [wallet, { mint: USDC_MINT }, { encoding: 'jsonParsed' }],
  ).catch(() => null);
  return held?.value.reduce((n, a) => n + (a.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0) ?? 0;
}

/** Jupiter v6 errors a dry-run can hit, in words. */
const JUPITER_ERRORS: Record<number, string> = { 6001: 'slippage tolerance exceeded', 6024: 'insufficient funds', 6017: 'exact-out amount not matched' };

let payerCache: { at: number; list: { wallet: string; usdc: number }[] } | null = null;

/**
 * Public wallets that hold USDC and can pay a fee, read from the chain: the signers of recent successful Jupiter swaps
 * that still held USDC afterwards, re-checked now (USDC via getTokenAccountsByOwner, SOL via getMultipleAccounts, and
 * the account must be a plain system account). Public RPCs refuse getTokenLargestAccounts on USDC, so this is the
 * keyless route.
 */
async function publicPayers(minUsdc: number): Promise<{ wallet: string; usdc: number }[]> {
  const pinned = process.env.RADAR_SIM_WALLET;
  if (pinned) return [{ wallet: pinned, usdc: Number.POSITIVE_INFINITY }];
  if (payerCache && Date.now() - payerCache.at < 30 * 60_000 && payerCache.list.some((p) => p.usdc >= minUsdc)) return payerCache.list;
  const sigs = await rpc<{ signature: string; err: unknown }[]>('getSignaturesForAddress', [NAMES_JUP, { limit: 40 }]);
  const seen = new Set<string>();
  const candidates: string[] = [];
  for (const s of sigs.filter((x) => !x.err).slice(0, 25)) {
    if (candidates.length >= 8) break;
    await pause(150);
    const tx = await rpc<Tx | null>('getTransaction', [s.signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 1 }]).catch(() => null);
    const signer = tx?.transaction.message.accountKeys.find((k) => k.signer)?.pubkey;
    if (!tx || tx.meta?.err || !signer || seen.has(signer)) continue;
    const left = tx.meta?.postTokenBalances?.find((b) => b.mint === USDC_MINT && b.owner === signer)?.uiTokenAmount.uiAmount ?? 0;
    if (left >= minUsdc + 1) { seen.add(signer); candidates.push(signer); }
  }
  if (!candidates.length) throw new CoinGeckoError('No recent Jupiter trader with USDC and SOL to simulate as; try again or set RADAR_SIM_WALLET', 503);
  const owners = await rpc<{ value: ({ owner: string; lamports: number } | null)[] }>('getMultipleAccounts', [candidates, { encoding: 'base64', dataSlice: { offset: 0, length: 0 } }]);
  const list: { wallet: string; usdc: number }[] = [];
  for (const [i, wallet] of candidates.entries()) {
    const acct = owners.value[i];
    if (acct?.owner !== SYSTEM || acct.lamports < 20_000_000) continue;
    const usdc = await usdcOf(wallet);
    if (usdc >= minUsdc + 1) list.push({ wallet, usdc });
  }
  if (!list.length) throw new CoinGeckoError('No recent Jupiter trader with USDC and SOL to simulate as; try again or set RADAR_SIM_WALLET', 503);
  payerCache = { at: Date.now(), list };
  return list;
}

/**
 * Find public payers ahead of the first visitor (and keep the list fresh), so a dry-run does not wait on the ~20 s
 * wallet search. Errors are only logged: the request path still searches on its own when the list is empty.
 */
export function warmPayers(everyMs = 20 * 60_000): void {
  const run = (tries = 3): Promise<void> =>
    publicPayers(100)
      .then((l) => console.log(`Radar dry-run: ${l.length} public payer(s) ready`))
      .catch((e) => {
        console.warn(`Radar dry-run: payer warm-up failed: ${e instanceof Error ? e.message : e}`);
        if (tries > 1) setTimeout(() => void run(tries - 1), 60_000).unref();
      });
  void run();
  setInterval(() => {
    payerCache = null;
    void run();
  }, everyMs).unref();
}

export type Simulation = {
  ok: boolean;
  error: string | null;
  slot: number;
  unitsConsumed: number | null;
  programs: string[];
  wallet: string;
  inUsdc: number;
  outAmount: string;
  route: string[];
  txSha256: string;
  logsTail: string[];
  rpc: string;
  at: string;
};

/**
 * Simulate the buy as a public wallet. Public wallets spend their USDC, so the payer's balance is read again right before
 * the simulation, and a run that still fails for funds (Jupiter 6024) is tried once more with freshly found wallets.
 */
export async function simulateBuy(mint: string, usd: number): Promise<Simulation> {
  for (let attempt = 0; ; attempt++) {
    const payers = await publicPayers(usd);
    let payer: { wallet: string; usdc: number } | undefined;
    for (const p of [...payers].sort((a, b) => b.usdc - a.usdc)) {
      const now = process.env.RADAR_SIM_WALLET ? Number.POSITIVE_INFINITY : await usdcOf(p.wallet);
      if (now >= usd + 1) { payer = { wallet: p.wallet, usdc: now }; break; }
    }
    if (!payer) { payerCache = null; if (attempt < 1) continue; throw new CoinGeckoError('No public wallet with enough USDC to simulate as right now; try again shortly', 503); }
    const sim = await simulateAs(mint, usd, payer.wallet);
    if (sim.ok || attempt >= 1 || !/"Custom":6024/.test(sim.error ?? '') || process.env.RADAR_SIM_WALLET) return sim;
    payerCache = null;
  }
}

async function simulateAs(mint: string, usd: number, wallet: string): Promise<Simulation> {
  const amount = Math.round(usd * 1e6);
  const payer = { wallet };
  const qRes = await fetch(
    `https://lite-api.jup.ag/swap/v1/quote?inputMint=${USDC_MINT}&outputMint=${mint}&amount=${amount}&slippageBps=100&restrictIntermediateTokens=true`,
    { signal: AbortSignal.timeout(15_000) },
  ).catch(() => null);
  const quote = (await qRes?.json().catch(() => null)) as { outAmount?: string; routePlan?: { swapInfo?: { label?: string } }[]; error?: string } | null;
  if (!quote?.outAmount) throw new CoinGeckoError(`Jupiter has no route for $${usd} USDC into this token${quote?.error ? `: ${quote.error}` : ''}`, 404);
  const sRes = await fetch('https://lite-api.jup.ag/swap/v1/swap', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ quoteResponse: quote, userPublicKey: payer.wallet, wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true }),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
  const swap = (await sRes?.json().catch(() => null)) as { swapTransaction?: string; error?: string } | null;
  if (!swap?.swapTransaction) throw new CoinGeckoError(`Jupiter could not build the swap: ${swap?.error ?? `HTTP ${sRes?.status ?? 'no answer'}`}`, 502);
  const sim = await rpc<{ context: { slot: number }; value: { err: unknown; logs: string[] | null; unitsConsumed?: number } }>('simulateTransaction', [
    swap.swapTransaction,
    { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true, commitment: 'processed' },
  ]);
  const logs = sim.value.logs ?? [];
  const programs = [...new Set(logs.map((l) => /^Program (\w+) invoke \[\d+\]/.exec(l)?.[1]).filter((p): p is string => Boolean(p)))].map((p) => NAMES[p] ?? p);
  return {
    ok: sim.value.err == null,
    error: sim.value.err == null ? null : explain(sim.value.err),
    slot: sim.context.slot,
    unitsConsumed: sim.value.unitsConsumed ?? null,
    programs,
    wallet: payer.wallet,
    inUsdc: usd,
    outAmount: quote.outAmount,
    route: (quote.routePlan ?? []).map((r) => r.swapInfo?.label ?? '?'),
    txSha256: createHash('sha256').update(Buffer.from(swap.swapTransaction, 'base64')).digest('hex'),
    logsTail: logs.slice(-6),
    rpc: new URL(rpcUrl()).host,
    at: new Date().toISOString(),
  };
}

/** The simulation's error with Jupiter's code named, e.g. `{"InstructionError":[3,{"Custom":6024}]} (Jupiter: insufficient funds)`. */
function explain(err: unknown): string {
  const raw = JSON.stringify(err);
  const code = Number(/"Custom":(\d+)/.exec(raw)?.[1]);
  return JUPITER_ERRORS[code] ? `${raw} (Jupiter: ${JUPITER_ERRORS[code]})` : raw;
}
