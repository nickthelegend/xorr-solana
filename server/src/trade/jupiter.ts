import { Connection, PublicKey, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import { getAccount, getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, unpackAccount } from '@solana/spl-token';
import { appliedReferralFee, feeConfig, feeLine, type FeeLine } from './fees.js';
import { compileTrade, decompileTrade, prepareTrade, type PreparedTrade } from './pipeline.js';

export type JupiterOrder = {
  inputMint: string; outputMint: string; inAmount: string; outAmount: string;
  otherAmountThreshold: string; slippageBps: number; swapMode: string;
  priceImpactPct: string;
  priceImpact?: number;
  routePlan?: Array<{ swapInfo: { label: string; inAmount: string; outAmount: string }; percent?: number }>;
  platformFee?: { amount: string; feeBps: number; feeMint?: string } | null;
  feeMint?: string; feeBps?: number; referralAccount?: string;
  transaction?: string | null; requestId?: string; router?: string; gasless?: boolean;
  signatureFeePayer?: string | null;
  fee: FeeLine;
};

const REFERRAL_PROGRAM = new PublicKey('REFER4ZgmyYx9c6He5XfaTMiGfdLwRnkV4RPp9t9iF3');

/** Check the actual fee-mint account as well as the quote, including the legacy and current SDK derivations. */
async function referralTokenReady(referral: string, mint: string, conn: Connection): Promise<boolean> {
  const authority = new PublicKey(referral);
  const token = new PublicKey(mint);
  const [referralInfo, mintInfo] = await conn.getMultipleAccountsInfo([authority, token], 'confirmed');
  if (!referralInfo?.owner.equals(REFERRAL_PROGRAM) || !mintInfo ||
      ![TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID].some((program) => program.equals(mintInfo.owner))) return false;
  const ata = getAssociatedTokenAddressSync(token, authority, true, mintInfo.owner);
  const [legacy] = PublicKey.findProgramAddressSync([Buffer.from('referral_ata'), authority.toBuffer(), token.toBuffer()], REFERRAL_PROGRAM);
  const addresses = [ata, legacy];
  const accounts = await conn.getMultipleAccountsInfo(addresses, 'confirmed');
  return accounts.some((info, i) => {
    try {
      const account = unpackAccount(addresses[i]!, info, mintInfo.owner);
      return account.isInitialized && !account.isFrozen && account.mint.equals(token);
    } catch { return false; }
  });
}

export async function quoteJupiter(params: {
  inputMint: string; outputMint: string; amount: string; slippageBps: number;
  taker?: string; receiver?: string; conn?: Connection;
}): Promise<JupiterOrder> {
  const key = process.env.JUPITER_API_KEY;
  if (!key) throw new Error('Setup required: JUPITER_API_KEY');
  if (!/^\d+$/.test(params.amount) || BigInt(params.amount) <= 0n) throw new Error('Trade amount must be positive raw units');
  new PublicKey(params.inputMint); new PublicKey(params.outputMint);
  if (!Number.isInteger(params.slippageBps) || params.slippageBps < 0 || params.slippageBps > 10_000) throw new Error('Invalid slippage');
  const config = feeConfig();
  const query = new URLSearchParams({
    inputMint: params.inputMint, outputMint: params.outputMint, amount: params.amount,
    slippageBps: String(params.slippageBps),
    // Only Metis returns an on-chain route we can simulate, amend, and send ourselves.
    excludeRouters: 'jupiterz,dflow,okx', maxSupportedTransactionVersion: '0',
    // The shared pipeline estimates its own priority fee and adds its own signed Sender tip.
    priorityFeeLamports: '0', jitoTipLamports: '0', broadcastFeeType: 'exactFee',
  });
  if (params.taker) query.set('taker', new PublicKey(params.taker).toBase58());
  if (params.receiver && params.receiver !== params.taker) query.set('receiver', new PublicKey(params.receiver).toBase58());
  if (config.bps && config.referralAccount) {
    query.set('referralAccount', config.referralAccount);
    query.set('referralFee', String(config.bps));
  }
  let response: Response;
  try {
    response = await fetch(`https://api.jup.ag/swap/v2/order?${query}`, {
      headers: { 'x-api-key': key, Accept: 'application/json' }, signal: AbortSignal.timeout(15_000),
    });
  } catch { throw new Error('Jupiter Swap V2 did not answer'); }
  if (!response.ok) throw new Error(`Jupiter Swap V2 HTTP ${response.status}`);
  const order = await response.json() as JupiterOrder;
  if (order.inputMint !== params.inputMint || order.outputMint !== params.outputMint || order.inAmount !== params.amount ||
      !/^\d+$/.test(order.outAmount) || BigInt(order.outAmount) <= 0n ||
      !/^\d+$/.test(order.otherAmountThreshold) || BigInt(order.otherAmountThreshold) <= 0n ||
      BigInt(order.otherAmountThreshold) > BigInt(order.outAmount) || order.swapMode !== 'ExactIn' ||
      !Number.isInteger(order.slippageBps) || order.slippageBps < 0 ||
      order.slippageBps > params.slippageBps) throw new Error('Jupiter returned an invalid quote');
  // V2 priceImpact is percentage points; the existing quote consumers use a decimal fraction.
  if (typeof order.priceImpact === 'number') order.priceImpactPct = String(Math.abs(order.priceImpact) / 100);
  order.fee = appliedReferralFee(config, order);
  if (order.fee.bps && config.referralAccount && order.fee.mint) {
    let ready: boolean;
    try {
      ready = await referralTokenReady(config.referralAccount, order.fee.mint,
        params.conn ?? new Connection(process.env.SOLANA_RPC_URL ?? 'https://api.mainnet-beta.solana.com', 'confirmed'));
    } catch { throw new Error('Jupiter referral account state unavailable'); }
    if (!ready) order.fee = feeLine(0, '0', null, 'not_applied');
  }
  return order;
}

/** Requotes for the actual taker, retaining the approved floor and fee rate; never relaxes either. */
export async function prepareJupiterTrade(params: {
  quote: JupiterOrder; taker: PublicKey; conn: Connection; mainnet: boolean;
  destination?: PublicKey; legacy?: boolean;
}): Promise<PreparedTrade> {
  const { quote, taker, conn, destination } = params;
  let receiver: PublicKey | undefined;
  let destinationProgram: PublicKey | undefined;
  if (destination) {
    const info = await conn.getAccountInfo(destination, 'confirmed');
    if (!info) throw new Error('Trade destination token account unavailable');
    destinationProgram = info.owner;
    const account = await getAccount(conn, destination, 'confirmed', info.owner);
    if (account.mint.toBase58() !== quote.outputMint) throw new Error('Trade destination has a different mint');
    receiver = account.owner;
  }
  const order = await quoteJupiter({ inputMint: quote.inputMint, outputMint: quote.outputMint,
    amount: quote.inAmount, slippageBps: quote.slippageBps, taker: taker.toBase58(), receiver: receiver?.toBase58(), conn });
  if (BigInt(order.otherAmountThreshold) < BigInt(quote.otherAmountThreshold) || order.fee.bps !== quote.fee.bps ||
      (order.feeBps ?? 0) > (quote.feeBps ?? 0)) throw new Error('Quote changed; review a fresh quote before signing');
  if (!order.transaction || order.router !== 'metis' || order.gasless || order.signatureFeePayer !== taker.toBase58()) {
    throw new Error('Jupiter did not return a self-sendable Metis transaction');
  }
  const transaction = VersionedTransaction.deserialize(Buffer.from(order.transaction, 'base64'));
  if (transaction.message.header.numRequiredSignatures !== 1 || !transaction.message.staticAccountKeys[0]!.equals(taker)) {
    throw new Error('Jupiter transaction requires an unexpected signer');
  }
  const { message, tables } = await decompileTrade(transaction, conn);
  // Agent USDC wallets are seeded token accounts, not ATAs. Keep that existing destination.
  if (destination && receiver) {
    const ata = getAssociatedTokenAddressSync(new PublicKey(order.outputMint), receiver, true, destinationProgram);
    if (!ata.equals(destination)) {
      let replaced = false;
      for (const ix of message.instructions) {
        if (ix.programId.toBase58() !== 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4') continue;
        for (const account of ix.keys) {
          if (account.pubkey.equals(ata) && account.isWritable) { account.pubkey = destination; replaced = true; }
        }
      }
      if (!replaced) throw new Error('Jupiter route cannot deliver to the agent token account');
    }
  }
  // No provider signature is accepted: the user or existing capped agent signs the final message.
  const unsigned = compileTrade(new TransactionMessage({ ...message }), message.instructions, tables, params.legacy ?? false);
  return prepareTrade({ transaction: unsigned, conn, fee: order.fee, mainnet: params.mainnet });
}
