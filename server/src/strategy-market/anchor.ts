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
 */
import { LAMPORTS_PER_SOL, PublicKey, Transaction, TransactionInstruction, sendAndConfirmTransaction } from '@solana/web3.js';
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

export type StrategyAnchorOutcome =
  | { anchored: true; signature: string; seq: number; head: string; slot: number | null }
  | { anchored: false; reason: 'off' | 'no_signals' | 'unchanged'; detail: string };

/** Publish one strategy's current head, unless the last anchor already holds it. */
export async function anchorStrategy(strategyId: string): Promise<StrategyAnchorOutcome> {
  const refusal = anchoringRefusal();
  if (refusal) return { anchored: false, reason: 'off', detail: refusal };
  const head = await one<{ seq: number; hash: string }>(
    `SELECT seq, hash FROM strategy_signals WHERE strategy_id = $1 ORDER BY seq DESC LIMIT 1`,
    [strategyId],
  );
  if (!head) return { anchored: false, reason: 'no_signals', detail: 'This strategy has no signals yet.' };
  const last = await one<{ seq: number }>(`SELECT seq FROM strategy_anchors WHERE strategy_id = $1 ORDER BY seq DESC LIMIT 1`, [strategyId]);
  if (last && last.seq >= head.seq) return { anchored: false, reason: 'unchanged', detail: `Already anchored at signal ${last.seq}.` };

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
  const status = await connection.getSignatureStatus(signature).catch(() => null);
  const slot = status?.value?.slot ?? null;
  await query(
    `INSERT INTO strategy_anchors (strategy_id, seq, head, memo, signature, cluster, signer, slot) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [strategyId, head.seq, head.hash, memo, signature, activeClusterKey(), signer.publicKey.toBase58(), slot],
  );
  return { anchored: true, signature, seq: head.seq, head: head.hash, slot };
}

let lastSweepAt = 0;

/** Every listed strategy whose head has moved since its last anchor, on the cadence. Leader only (the scheduler tick). */
export async function strategyAnchorSweep(force = false): Promise<{ anchored: number; failed: number } | undefined> {
  if (anchoringRefusal()) return undefined;
  if (!force && Date.now() - lastSweepAt < STRATEGY_ANCHOR_EVERY_MS) return undefined;
  lastSweepAt = Date.now();
  const due = await query<{ id: string }>(
    `SELECT s.id FROM market_strategies s
      WHERE s.chain = current_setting('xorr.chain_key') AND s.first_listed_at IS NOT NULL
        AND (SELECT max(seq) FROM strategy_signals g WHERE g.strategy_id = s.id) >
            COALESCE((SELECT max(seq) FROM strategy_anchors a WHERE a.strategy_id = s.id), 0)`,
  );
  let anchored = 0;
  let failed = 0;
  for (const s of due) {
    try {
      const out = await anchorStrategy(s.id);
      if (out.anchored) anchored += 1;
    } catch (e) {
      // An anchor is a claim about the record, never a precondition for writing it.
      failed += 1;
      log.error(`[strategy-anchor] ${s.id} failed:`, e instanceof Error ? e.message : e);
    }
  }
  return { anchored, failed };
}

export type AnchorCheck = {
  seq: number;
  signature: string;
  cluster: string;
  slot: number | null;
  blockTime: string | null;
  ok: boolean;
  detail: string;
};

/**
 * Read one anchor's transaction back from the chain and check it: it landed without error, it carries exactly the
 * expected memo, the memo names `expectedHead` at its seq, and the anchoring key signed it.
 */
export async function checkAnchor(
  a: { seq: number; signature: string; cluster: string; signer: string; memo: string },
  strategyId: string,
  expectedHead: string | undefined,
): Promise<AnchorCheck> {
  const base = { seq: a.seq, signature: a.signature, cluster: a.cluster };
  if (a.cluster !== activeClusterKey()) {
    return { ...base, slot: null, blockTime: null, ok: false, detail: `Anchored on ${a.cluster}; this executor reads ${activeClusterKey()} and cannot check it.` };
  }
  const tx = await connection.getTransaction(a.signature, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 }).catch(() => null);
  if (!tx) return { ...base, slot: null, blockTime: null, ok: false, detail: 'The cluster has no transaction with this signature.' };
  const slot = tx.slot;
  const blockTime = tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : null;
  if (tx.meta?.err) return { ...base, slot, blockTime, ok: false, detail: `The transaction failed on chain: ${JSON.stringify(tx.meta.err)}.` };
  const msg = tx.transaction.message;
  const keys = msg.staticAccountKeys.map((k) => k.toBase58());
  const memoIndex = keys.indexOf(MEMO_PROGRAM.toBase58());
  const ix = msg.compiledInstructions.find((i) => i.programIdIndex === memoIndex);
  if (!ix) return { ...base, slot, blockTime, ok: false, detail: 'The transaction has no memo instruction.' };
  const onChain = Buffer.from(ix.data).toString('utf8');
  const signerIndex = keys.indexOf(a.signer);
  const signed = signerIndex >= 0 && signerIndex < msg.header.numRequiredSignatures;
  if (!signed) return { ...base, slot, blockTime, ok: false, detail: `The anchoring key ${a.signer} did not sign it.` };
  const expected = expectedHead === undefined ? null : memoText(strategyId, a.seq, expectedHead);
  if (expected === null) return { ...base, slot, blockTime, ok: false, detail: `The chain held here has no signal ${a.seq}, which this anchor committed to.` };
  if (onChain !== expected) {
    return { ...base, slot, blockTime, ok: false, detail: `The memo on chain is "${onChain}", but signal ${a.seq} here now hashes to ${expectedHead}.` };
  }
  return { ...base, slot, blockTime, ok: true, detail: `Signal ${a.seq}'s hash is in a memo signed by ${a.signer} at slot ${slot}.` };
}
