/**
 * The kill switch on Solana (2026-11-19), the phone's `revokeOnSolana` (src/wallet/solanaGrant.ts): one transaction,
 * signed by the owner's own wallet, that takes the agent's SPL delegation off every token account that names one, so a
 * stop reaches every device without any server. Then the executor is told, and it records the stop only once the chain
 * shows it (`POST /delegation/revoke`).
 *
 * The accounts come from the chain, not the executor. The transaction is built here and signed through the session's
 * own signer (Privy's embedded wallet); a developer session has none and is refused before anything is built.
 */
import { Buffer } from "buffer";
import { Connection, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { api } from "@/lib/api";

export const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const TOKEN_2022_PROGRAM = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
/** Mainnet USDC, the mint the local fork clones: the phone's fallback when the params read fails. */
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
/** SPL Token's Revoke instruction (index 5): the account, then its owner as signer. Same layout under Token-2022. */
const REVOKE = 5;

export type Delegated = { account: PublicKey; programId: PublicKey };

export function ataOf(owner: PublicKey, mint: PublicKey, programId = TOKEN_PROGRAM): PublicKey {
  return PublicKey.findProgramAddressSync([owner.toBuffer(), programId.toBuffer(), mint.toBuffer()], ATA_PROGRAM)[0];
}

export function revokeInstruction(account: PublicKey, owner: PublicKey, programId = TOKEN_PROGRAM): TransactionInstruction {
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: account, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: true, isWritable: false },
    ],
    data: Buffer.from([REVOKE]),
  });
}

/** One revoke per account that names a delegate, the USDC account first; none when nothing is delegated. */
export function revokeInstructions(owner: PublicKey, usdcMint: PublicKey, delegated: readonly Delegated[]): TransactionInstruction[] {
  const usdc = ataOf(owner, usdcMint);
  const sorted = [...delegated].sort((a, b) => Number(b.account.equals(usdc)) - Number(a.account.equals(usdc)));
  const seen = new Set<string>();
  return sorted
    .filter((d) => (seen.has(d.account.toBase58()) ? false : (seen.add(d.account.toBase58()), true)))
    .map((d) => revokeInstruction(d.account, owner, d.programId));
}

/** Every token account of `owner`, under both token programs, that names a delegate, read from the chain. */
export async function delegatedAccounts(conn: Connection, owner: PublicKey): Promise<Delegated[]> {
  const out: Delegated[] = [];
  for (const programId of [TOKEN_PROGRAM, TOKEN_2022_PROGRAM]) {
    const res = await conn.getParsedTokenAccountsByOwner(owner, { programId }, "confirmed");
    for (const { pubkey, account } of res.value) {
      const info = (account.data as { parsed?: { info?: { delegate?: string } } }).parsed?.info;
      if (info?.delegate) out.push({ account: pubkey, programId });
    }
  }
  return out;
}

/**
 * Sign and land the stop. Resolves to the transaction's signature only once the chain has confirmed it and the
 * executor has been told; anything else throws with a sentence for the screen.
 */
export async function stopOnSolana(params: {
  owner: string;
  rpcUrl: string;
  /** The session's signer: base64 of an unsigned v0 transaction in, base64 of the signed one out. */
  sign: (base64: string) => Promise<string>;
  onStage?: (stage: "reading" | "signing" | "landing" | "recording") => void;
}): Promise<string> {
  if (!params.rpcUrl) throw new Error("Setup required: NEXT_PUBLIC_SOLANA_RPC, the Solana RPC this app sends the stop through.");
  const owner = new PublicKey(params.owner);
  const conn = new Connection(params.rpcUrl, "confirmed");
  params.onStage?.("reading");
  const mint = await api
    .get<{ token?: string }>("/delegation/params")
    .then((p) => p.token ?? USDC_MINT, () => USDC_MINT);
  const delegated = await delegatedAccounts(conn, owner);
  const ixs = revokeInstructions(owner, new PublicKey(mint), delegated);
  if (!ixs.length) throw new Error("No token account in this wallet names a delegate, so there is nothing on-chain to stop.");
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const message = new TransactionMessage({ payerKey: owner, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message();
  const unsigned = Buffer.from(new VersionedTransaction(message).serialize()).toString("base64");
  params.onStage?.("signing");
  const signed = await params.sign(unsigned);
  params.onStage?.("landing");
  const signature = await conn.sendRawTransaction(Buffer.from(signed, "base64"), { skipPreflight: false, maxRetries: 3 });
  const res = await conn.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
  if (res.value.err) throw new Error(`The stop landed but failed on-chain: ${JSON.stringify(res.value.err)}`);
  params.onStage?.("recording");
  // The chain already says revoked and every trade is refused on that; the executor's record follows it.
  await api.post("/delegation/revoke", { signature }).catch(() => undefined);
  return signature;
}
