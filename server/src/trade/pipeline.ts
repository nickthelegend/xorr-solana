import {
  ComputeBudgetProgram, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction,
  type AddressLookupTableAccount, type Connection, type TransactionInstruction,
} from '@solana/web3.js';
import { feeLine, type FeeLine } from './fees.js';

export const MAX_COMPUTE_UNITS = 1_400_000;
export const MAX_PRIORITY_LAMPORTS = 1_000_000;
// Helius SWQOS-only, published Sender minimum. Included BEFORE simulation and wallet signing.
export const SENDER_TIP_LAMPORTS = 5_000;
export const SENDER_TIP_ACCOUNT = new PublicKey('4ACfpUFoaSD9bfPdeu6DBt89gB6ENTeHBXCAi87NhDEE');

async function rpcRead<T>(operation: Promise<T>, action: string): Promise<T> {
  try { return await operation; } catch { throw new Error(`Solana ${action} unavailable`); }
}

/** Simulate the exact message. A load-balanced RPC can answer BlockhashNotFound for a blockhash another of its
 * nodes just handed out; only then re-simulate with the node's own blockhash (a program's result does not depend
 * on it, and the returned bytes keep the original blockhash). Every other error stays an error. */
async function simulateExact(conn: Connection, tx: VersionedTransaction) {
  const first = await rpcRead(conn.simulateTransaction(tx, { sigVerify: false, commitment: 'confirmed' }), 'simulation');
  if (first.value.err !== 'BlockhashNotFound') return first;
  return rpcRead(conn.simulateTransaction(tx, { sigVerify: false, commitment: 'confirmed', replaceRecentBlockhash: true }), 'simulation');
}

export type PreparedTrade = {
  transaction: string;
  blockhash: string;
  lastValidBlockHeight: number;
  fee: FeeLine;
  computeUnits: number;
  simulatedUnits: number;
  microLamports: number;
  priorityFeeLamports: number;
  tipLamports: number;
  transport: 'rpc' | 'helius-sender';
};

/**
 * 20% headroom by default. Order-book matching (Velocity place-and-take) can consume far more at
 * landing than in simulation when the book moves, so such venues pass a larger `margin`.
 */
export function computeUnitLimit(consumed: number | undefined, margin = 1.2): number {
  if (!Number.isSafeInteger(consumed) || consumed! <= 0 || consumed! > MAX_COMPUTE_UNITS) {
    throw new Error('Simulation did not report valid compute units');
  }
  if (!(margin >= 1.2 && margin <= 4)) throw new Error('Invalid compute margin');
  return Math.min(MAX_COMPUTE_UNITS, Math.ceil(consumed! * margin));
}

/** Recent writable-account fees, 75th percentile, capped at 0.001 SOL for this CU limit. */
export function priorityPrice(fees: number[], units: number): number {
  if (!Number.isSafeInteger(units) || units < 1 || units > MAX_COMPUTE_UNITS) throw new Error('Invalid compute limit');
  const samples = fees.filter((n) => Number.isSafeInteger(n) && n >= 0).sort((a, b) => a - b);
  if (!samples.length) throw new Error('Recent priority fee estimate unavailable');
  return Math.min(Math.floor(MAX_PRIORITY_LAMPORTS * 1e6 / units), Math.max(1, samples[Math.ceil(samples.length * 0.75) - 1]!));
}

export async function decompileTrade(transaction: VersionedTransaction, conn: Connection): Promise<{
  message: TransactionMessage; tables: AddressLookupTableAccount[];
}> {
  const tables = await Promise.all(transaction.message.addressTableLookups.map(async ({ accountKey }) => {
    const { value } = await rpcRead(conn.getAddressLookupTable(accountKey), 'address lookup table');
    if (!value) throw new Error('Swap address lookup table unavailable');
    return value;
  }));
  return { message: TransactionMessage.decompile(transaction.message, { addressLookupTableAccounts: tables }), tables };
}

export function compileTrade(message: TransactionMessage, instructions: TransactionInstruction[],
  tables: AddressLookupTableAccount[], legacy: boolean): VersionedTransaction {
  const next = new TransactionMessage({ ...message, instructions });
  return new VersionedTransaction(legacy ? next.compileToLegacyMessage() : next.compileToV0Message(tables));
}

/** Shared by all venues. Builds unsigned bytes only; no wallet or delegate keys are accessed here. */
export async function prepareTrade(params: {
  transaction: VersionedTransaction; conn: Connection; fee?: FeeLine; mainnet: boolean;
  computeMargin?: number;
  reserveDevnetCompute?: boolean;
}): Promise<PreparedTrade> {
  const { transaction, conn, mainnet } = params;
  if (transaction.signatures.some((s) => s.some((b) => b !== 0))) throw new Error('Trade preparation requires an unsigned transaction');
  const { message, tables } = await decompileTrade(transaction, conn);
  const latest = await rpcRead(conn.getLatestBlockhash('confirmed'), 'recent blockhash');
  message.recentBlockhash = latest.blockhash;
  const transport = mainnet && process.env.HELIUS_API_KEY ? 'helius-sender' : 'rpc';
  const tipLamports = transport === 'helius-sender' ? SENDER_TIP_LAMPORTS : 0;
  const instructions = message.instructions.filter((ix) =>
    !ix.programId.equals(ComputeBudgetProgram.programId) || ![2, 3].includes(ix.data[0]!));
  if (tipLamports) instructions.push(SystemProgram.transfer({
    fromPubkey: message.payerKey, toPubkey: SENDER_TIP_ACCOUNT, lamports: tipLamports,
  }));
  const legacy = transaction.message.version === 'legacy';
  const candidate = compileTrade(message, [ComputeBudgetProgram.setComputeUnitLimit({ units: MAX_COMPUTE_UNITS }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 0 }), ...instructions], tables, legacy);
  const simulation = await simulateExact(conn, candidate);
  if (simulation.value.err) throw new Error(`Trade simulation failed: ${JSON.stringify(simulation.value.err)}`);
  const estimatedLimit = computeUnitLimit(simulation.value.unitsConsumed, params.computeMargin);
  const computeUnits = !mainnet && params.reserveDevnetCompute ? MAX_COMPUTE_UNITS : estimatedLimit;
  const lockedWritableAccounts = [...new Map(instructions.flatMap((ix) => ix.keys)
    .filter((k) => k.isWritable).map((k) => [k.pubkey.toBase58(), k.pubkey])).values()].slice(0, 128);
  const microLamports = mainnet ? priorityPrice((await rpcRead(conn.getRecentPrioritizationFees({ lockedWritableAccounts }), 'recent fee estimate'))
    .map((f) => f.prioritizationFee), computeUnits) : 0;
  const final = compileTrade(message, [
    ComputeBudgetProgram.setComputeUnitLimit({ units: computeUnits }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports }), ...instructions,
  ], tables, legacy);
  const raw = final.serialize();
  if (raw.length > 1232) throw new Error('Trade exceeds the wallet transaction size limit');
  // Simulate the actual final message, including priority fees and tip, before requesting a signature.
  const checked = await simulateExact(conn, final);
  if (checked.value.err) throw new Error(`Trade simulation failed: ${JSON.stringify(checked.value.err)}`);
  return {
    transaction: Buffer.from(raw).toString('base64'), ...latest, fee: params.fee ?? feeLine(),
    computeUnits, simulatedUnits: simulation.value.unitsConsumed!, microLamports,
    priorityFeeLamports: Math.ceil(computeUnits * microLamports / 1e6), tipLamports, transport,
  };
}
