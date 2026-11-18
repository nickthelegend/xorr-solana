/**
 * Publishing a strategy's chain head on Solana, and checking what was published (2026-11-18).
 *
 * The existing audit anchor (`audit/anchor.ts`) publishes each wallet's audit head to an anchor CONTRACT on Base, and is
 * off on a Solana executor (`ANCHOR_ADDRESS` is EVM-only). The Strategy Market keeps the same discipline — a head is a
 * commitment to a state, published on a cadence by the leader's sweep, skipped when nothing changed, and compared
 * against the local chain by the verifier — and publishes on the Solana cluster this executor runs on, with the SPL
 * Memo program: one memo per anchor, `xorr-strategy-market:v1:<strategy>:<seq>:<head>`, signed by the executor's
 * delegate key (the key the app names as the bot's) and paid for by its payer key.
 *
 * Locally that is the localnet validator, where the payer is topped up by an airdrop the validator itself grants. On
 * devnet the payer must be funded by hand; on mainnet anchoring is off unless `XORR_STRATEGY_ANCHOR=on` is set, because
 * every anchor there is a real transaction paid in real SOL.
 *
 * A row in `strategy_anchors` is written only after the transaction has been read back, through the same connection the
 * verifier reads with, and found to carry exactly the expected memo. A signature the cluster later does not know is
 * reported for what it is — the chain was reset (its genesis changed), the validator pruned that slot
 * (`solana-test-validator` keeps only `--limit-ledger-size` shreds, 10,000 by default, about a minute of slots), or the
 * anchor went elsewhere — never as a mismatch, and the sweep publishes the head again.
 */
import { LAMPORTS_PER_SOL, PublicKey, Transaction, TransactionInstruction, sendAndConfirmTransaction, type VersionedTransactionResponse } from '@solana/web3.js';
import { one, query } from '../db/index.js';
import { log } from '../http/request-id.js';
import { connection } from '../solana/connection.js';
import { DEFAULT_MINTS, activeClusterKey, rpcUrl } from '../solana/clusters.js';
import { delegateKeypair, payerKeypair } from '../solana/keys.js';

export const MEMO_PROGRAM = new PublicKey(DEFAULT_MINTS.MEMO_V2);
export const STRATEGY_ANCHOR_EVERY_MS = Number(process.env.STRATEGY_ANCHOR_EVERY_MS ?? 3_600_000);

export function memoText(strategyId: string, seq: number, head: string): string {
  return `xorr-strategy-market:v1:${strategyId}:${seq}:${head}`;
}

/** Why anchoring is off here, or null when it is on. */
export function anchoringRefusal(): string | null {
  const cluster = activeClusterKey();
  if (cluster === 'solana-mainnet' && process.env.XORR_STRATEGY_ANCHOR !== 'on') {
    return 'Strategy anchoring on mainnet spends real SOL and is off until XORR_STRATEGY_ANCHOR=on is set.';
  }
  if (process.env.XORR_STRATEGY_ANCHOR === 'off') return 'Strategy anchoring is turned off on this deployment (XORR_STRATEGY_ANCHOR=off).';
  return null;
}

/** The RPC's host and port only: a provider URL can carry a key in its path or query, and this text is public. */
export function rpcHost(): string {
  try {
    const u = new URL(rpcUrl());
    return u.port ? `${u.hostname}:${u.port}` : u.hostname;
  } catch {
    return 'an unparseable RPC URL';
  }
}

/** The cluster this executor reads, named for people: `solana-localnet (127.0.0.1:8899)`. */
export function clusterLabel(): string {
  return `${activeClusterKey()} (${rpcHost()})`;
}

function localValidator(): boolean {
  const cluster = activeClusterKey();
  if (cluster !== 'solana-localnet' && cluster !== 'solana-fork') return false;
  try {
    return ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(new URL(rpcUrl(cluster)).hostname);
  } catch {
    return false;
  }
}

/** On a local validator only: ask it for fee SOL when the payer is nearly out. */
async function ensureFeeSol(payer: PublicKey): Promise<void> {
  const balance = await connection.getBalance(payer, 'confirmed');
  if (balance >= 0.01 * LAMPORTS_PER_SOL) return;
  if (!localValidator()) {
    throw new Error(`Setup required: the anchor payer ${payer.toBase58()} holds ${balance / LAMPORTS_PER_SOL} SOL on ${activeClusterKey()}; fund it to publish anchors.`);
  }
  const sig = await connection.requestAirdrop(payer, LAMPORTS_PER_SOL);
  const latest = await connection.getLatestBlockhash('confirmed');
  await connection.confirmTransaction({ signature: sig, ...latest }, 'confirmed');
}

/** The one read both the anchorer and the verifier use. RPC errors throw; only "no such transaction" is null. */
export async function readAnchorTx(signature: string): Promise<VersionedTransactionResponse | null> {
  return connection.getTransaction(signature, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 });
}

/** Read a just-confirmed transaction back, allowing the RPC a moment to serve what it has confirmed. */
async function readBack(signature: string, tries = 10): Promise<VersionedTransactionResponse | null> {
  for (let i = 0; i < tries; i++) {
    const tx = await readAnchorTx(signature);
    if (tx) return tx;
    await new Promise((r) => setTimeout(r, 400));
  }
  return null;
}

/** Whether a transaction that was found carries this anchor: landed, memo exact, signed by the anchoring key. */
export function inspectAnchorTx(
  tx: VersionedTransactionResponse,
  strategyId: string,
  seq: number,
  expectedHead: string | undefined,
  signer: string,
): { ok: boolean; detail: string } {
  if (tx.meta?.err) return { ok: false, detail: `The transaction failed on chain: ${JSON.stringify(tx.meta.err)}.` };
  const msg = tx.transaction.message;
  const keys = msg.staticAccountKeys.map((k) => k.toBase58());
  const memoIndex = keys.indexOf(MEMO_PROGRAM.toBase58());
  const ix = msg.compiledInstructions.find((i) => i.programIdIndex === memoIndex);
  if (memoIndex < 0 || !ix) return { ok: false, detail: 'The transaction has no memo instruction.' };
  const onChain = Buffer.from(ix.data).toString('utf8');
  const signerIndex = keys.indexOf(signer);
  if (!(signerIndex >= 0 && signerIndex < msg.header.numRequiredSignatures)) return { ok: false, detail: `The anchoring key ${signer} did not sign it.` };
  if (expectedHead === undefined) return { ok: false, detail: `The chain held here has no signal ${seq}, which this anchor committed to.` };
  if (onChain !== memoText(strategyId, seq, expectedHead)) {
    return { ok: false, detail: `The memo on chain is "${onChain}", but signal ${seq} here now hashes to ${expectedHead}.` };
  }
  return { ok: true, detail: `Signal ${seq}'s hash is in a memo signed by ${signer} at slot ${tx.slot}.` };
}

export type StrategyAnchorOutcome =
  | { anchored: true; signature: string; seq: number; head: string; slot: number; reanchored: boolean }
  | { anchored: false; reason: 'off' | 'no_signals' | 'unchanged' | 'mismatch' | 'unreachable'; detail: string };

type AnchorRow = { seq: number; signature: string; cluster: string; signer: string; memo: string; slot: string | number | null; genesis_hash: string | null };

/**
 * Publish one strategy's current head, unless its last anchor already holds it and can still be read back here. A last
 * anchor the cluster no longer has (reset, pruned, another cluster) is published again; one that is found but does not
 * match is evidence and is left alone — re-anchoring over it would bless whatever changed.
 */
export async function anchorStrategy(strategyId: string): Promise<StrategyAnchorOutcome> {
  const refusal = anchoringRefusal();
  if (refusal) return { anchored: false, reason: 'off', detail: refusal };
  const head = await one<{ seq: number; hash: string }>(
    `SELECT seq, hash FROM strategy_signals WHERE strategy_id = $1 ORDER BY seq DESC LIMIT 1`,
    [strategyId],
  );
  if (!head) return { anchored: false, reason: 'no_signals', detail: 'This strategy has no signals yet.' };
  const last = await one<AnchorRow>(
    `SELECT seq, signature, cluster, signer, memo, slot, genesis_hash FROM strategy_anchors WHERE strategy_id = $1 ORDER BY seq DESC, at DESC, id DESC LIMIT 1`,
    [strategyId],
  );
  let reanchored = false;
  if (last && last.seq >= head.seq) {
    const hashAtLast =
      last.seq === head.seq
        ? head.hash
        : (await one<{ hash: string }>(`SELECT hash FROM strategy_signals WHERE strategy_id = $1 AND seq = $2`, [strategyId, last.seq]))?.hash;
    const check = await checkAnchor(last, strategyId, hashAtLast);
    if (check.status === 'match') return { anchored: false, reason: 'unchanged', detail: `Already anchored at signal ${last.seq}.` };
    if (check.status === 'mismatch') return { anchored: false, reason: 'mismatch', detail: check.detail };
    if (check.status === 'unreachable') return { anchored: false, reason: 'unreachable', detail: check.detail };
    // not_found or other_cluster: the last anchor cannot be read here, so publish the head again.
    log.warn(`[strategy-anchor] ${strategyId} re-anchoring signal ${head.seq}: ${check.detail}`);
    reanchored = true;
  }

  const payer = payerKeypair();
  const signer = delegateKeypair();
  await ensureFeeSol(payer.publicKey);
  const memo = memoText(strategyId, head.seq, head.hash);
  const tx = new Transaction().add(
    new TransactionInstruction({
      programId: MEMO_PROGRAM,
      keys: [{ pubkey: signer.publicKey, isSigner: true, isWritable: false }],
      data: Buffer.from(memo, 'utf8'),
    }),
  );
  tx.feePayer = payer.publicKey;
  const signature = await sendAndConfirmTransaction(connection, tx, [payer, signer], { commitment: 'confirmed' });
  // Store only what landed: the verifier's own read must find it and see exactly this memo.
  const landed = await readBack(signature);
  if (!landed) {
    throw new Error(`Anchor ${signature} was reported confirmed, but ${clusterLabel()} has no transaction with that signature on read-back; nothing was stored.`);
  }
  const seen = inspectAnchorTx(landed, strategyId, head.seq, head.hash, signer.publicKey.toBase58());
  if (!seen.ok) throw new Error(`Anchor ${signature} on ${clusterLabel()} does not read back as sent: ${seen.detail} Nothing was stored.`);
  const genesis = await connection.getGenesisHash();
  await query(
    `INSERT INTO strategy_anchors (strategy_id, seq, head, memo, signature, cluster, signer, slot, genesis_hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [strategyId, head.seq, head.hash, memo, signature, activeClusterKey(), signer.publicKey.toBase58(), landed.slot, genesis],
  );
  return { anchored: true, signature, seq: head.seq, head: head.hash, slot: landed.slot, reanchored };
}

let lastSweepAt = 0;

/**
 * Every listed strategy whose head is not held by a readable anchor, on the cadence. Leader only (the scheduler tick).
 * `anchorStrategy` decides per strategy: a moved head, or a last anchor this cluster cannot find, is published.
 */
export async function strategyAnchorSweep(force = false): Promise<{ anchored: number; reanchored: number; failed: number } | undefined> {
  if (anchoringRefusal()) return undefined;
  if (!force && Date.now() - lastSweepAt < STRATEGY_ANCHOR_EVERY_MS) return undefined;
  lastSweepAt = Date.now();
  const listed = await query<{ id: string }>(
    `SELECT s.id FROM market_strategies s
      WHERE s.chain = current_setting('xorr.chain_key') AND s.first_listed_at IS NOT NULL
        AND EXISTS (SELECT 1 FROM strategy_signals g WHERE g.strategy_id = s.id)`,
  );
  let anchored = 0;
  let reanchored = 0;
  let failed = 0;
  for (const s of listed) {
    try {
      const out = await anchorStrategy(s.id);
      if (out.anchored) {
        anchored += 1;
        if (out.reanchored) reanchored += 1;
      } else if (out.reason === 'mismatch' || out.reason === 'unreachable') {
        failed += 1;
        log.error(`[strategy-anchor] ${s.id} not anchored (${out.reason}): ${out.detail}`);
      }
    } catch (e) {
      // An anchor is a claim about the record, never a precondition for writing it.
      failed += 1;
      log.error(`[strategy-anchor] ${s.id} failed:`, e instanceof Error ? e.message : e);
    }
  }
  return { anchored, reanchored, failed };
}

/**
 * - `match`: found, and it commits to the chain held here.
 * - `mismatch`: found, and it does not (failed, wrong memo, wrong signer, or a signal that is gone).
 * - `not_found`: this cluster has no such transaction; `why` says whether it was reset, pruned, or neither is known.
 * - `other_cluster`: written on a cluster this executor does not read.
 * - `unreachable`: the RPC did not answer, so nothing was checked.
 */
export type AnchorStatus = 'match' | 'mismatch' | 'not_found' | 'other_cluster' | 'unreachable';
export type NotFoundWhy = 'reset' | 'pruned' | 'unknown';

export type AnchorCheck = {
  seq: number;
  signature: string;
  cluster: string;
  slot: number | null;
  blockTime: string | null;
  ok: boolean;
  status: AnchorStatus;
  why?: NotFoundWhy;
  detail: string;
};

const short = (h: string) => `${h.slice(0, 8)}…`;

/** Why a signature this cluster does not know is missing: compare the genesis and slots recorded at anchor time. */
async function explainNotFound(a: { slot?: string | number | null; genesis_hash?: string | null }): Promise<{ why: NotFoundWhy; detail: string }> {
  const where = `Not found on ${clusterLabel()}`;
  const [genesis, slotNow, firstKept] = await Promise.all([
    connection.getGenesisHash(),
    connection.getSlot('confirmed'),
    connection.getFirstAvailableBlock().catch(() => null),
  ]);
  const anchoredAt = a.slot === null || a.slot === undefined ? null : Number(a.slot);
  if (a.genesis_hash && a.genesis_hash !== genesis) {
    return {
      why: 'reset',
      detail: `${where}: this chain was reset since the anchor was written (its genesis was ${short(a.genesis_hash)} and is now ${short(genesis)}). The anchor cannot be checked here; the next anchor sweep publishes the head again.`,
    };
  }
  if (anchoredAt !== null && anchoredAt > slotNow) {
    return {
      why: 'reset',
      detail: `${where}: this chain was reset since the anchor was written (the anchor is at slot ${anchoredAt}; the chain is only at slot ${slotNow}). The next anchor sweep publishes the head again.`,
    };
  }
  if (anchoredAt !== null && firstKept !== null && anchoredAt < firstKept) {
    if (a.genesis_hash) {
      return {
        why: 'pruned',
        detail: `${where}: the chain was not reset, but this validator no longer keeps slot ${anchoredAt} (its history now starts at slot ${firstKept}), so the transaction cannot be read back. The next anchor sweep publishes the head again.`,
      };
    }
    return {
      why: 'unknown',
      detail: `${where}: this cluster's history now starts at slot ${firstKept}, after the anchor's slot ${anchoredAt}, so the chain was reset or has pruned that slot since the anchor was written. The next anchor sweep publishes the head again.`,
    };
  }
  return {
    why: 'unknown',
    detail: `${where}: this cluster has no transaction with this signature, so it was likely reset since the anchor was written, or the anchor was sent to another cluster.`,
  };
}

/**
 * Read one anchor's transaction back from the chain and check it: it landed without error, it carries exactly the
 * expected memo, the memo names `expectedHead` at its seq, and the anchoring key signed it. A transaction that is not
 * there is `not_found`, with the reason, never a mismatch.
 */
export async function checkAnchor(
  a: { seq: number; signature: string; cluster: string; signer: string; memo: string; slot?: string | number | null; genesis_hash?: string | null },
  strategyId: string,
  expectedHead: string | undefined,
): Promise<AnchorCheck> {
  const recordedSlot = a.slot === null || a.slot === undefined ? null : Number(a.slot);
  const base = { seq: a.seq, signature: a.signature, cluster: a.cluster };
  if (a.cluster !== activeClusterKey()) {
    return {
      ...base,
      slot: recordedSlot,
      blockTime: null,
      ok: false,
      status: 'other_cluster',
      detail: `Anchored on ${a.cluster}; this executor reads ${clusterLabel()} and cannot check it.`,
    };
  }
  let tx: VersionedTransactionResponse | null;
  try {
    tx = await readAnchorTx(a.signature);
  } catch (e) {
    return {
      ...base,
      slot: recordedSlot,
      blockTime: null,
      ok: false,
      status: 'unreachable',
      detail: `Could not read ${clusterLabel()}: ${e instanceof Error ? e.message : String(e)}.`,
    };
  }
  if (!tx) {
    try {
      const { why, detail } = await explainNotFound(a);
      return { ...base, slot: recordedSlot, blockTime: null, ok: false, status: 'not_found', why, detail };
    } catch (e) {
      return {
        ...base,
        slot: recordedSlot,
        blockTime: null,
        ok: false,
        status: 'not_found',
        why: 'unknown',
        detail: `Not found on ${clusterLabel()}, and the cluster could not say why: ${e instanceof Error ? e.message : String(e)}.`,
      };
    }
  }
  const blockTime = tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : null;
  const seen = inspectAnchorTx(tx, strategyId, a.seq, expectedHead, a.signer);
  return { ...base, slot: tx.slot, blockTime, ok: seen.ok, status: seen.ok ? 'match' : 'mismatch', detail: seen.detail };
}
