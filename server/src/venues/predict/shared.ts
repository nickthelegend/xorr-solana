import { PublicKey, VersionedTransaction } from '@solana/web3.js';
import { feeLine } from '../../trade/fees.js';
import { prepareTrade } from '../../trade/pipeline.js';
import { assertUnsigned, mainnetConnection, walletKey } from '../perps/shared.js';

export { walletKey };
export const USDC = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
export const categories = [
  'crypto',
  'sports',
  'politics',
  'culture',
  'esports',
  'economics',
  'tech',
] as const;
export type TradeInput = {
  market: string;
  side: 'yes' | 'no';
  action: 'buy' | 'sell';
  amount: string;
  owner?: string;
  position?: string;
  slippageBps?: number;
};
export class PredictionError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 403 | 409 | 451 | 502 = 400,
  ) {
    super(message);
  }
}
export function address(value: string): PublicKey {
  try {
    return new PublicKey(value);
  } catch {
    throw new PredictionError('Invalid Solana public key');
  }
}
/** Exact six-decimal input; no exponent syntax or floating-point accounting. */
export function rawAmount(value: string): bigint {
  if (!/^\d{1,12}(?:\.\d{1,6})?$/.test(value))
    throw new PredictionError('Amount requires at most six decimals');
  const [whole, fraction = ''] = value.split('.');
  const raw = BigInt(whole!) * 1_000_000n + BigInt(fraction.padEnd(6, '0'));
  if (raw <= 0n || raw > BigInt(Number.MAX_SAFE_INTEGER))
    throw new PredictionError('Amount is out of range');
  return raw;
}
export function platformFee() {
  return feeLine(0, '0', null, 'not_applied');
}
export async function prepare(transaction: VersionedTransaction, owner: string, rpc: string) {
  assertUnsigned(transaction, owner);
  const result = await prepareTrade({
    transaction,
    conn: await mainnetConnection(rpc),
    mainnet: true,
    fee: platformFee(),
  });
  return {
    ...result,
    unsignedTx: result.transaction,
    signWith: owner,
    signing: 'external',
    cluster: 'mainnet-beta',
  };
}
