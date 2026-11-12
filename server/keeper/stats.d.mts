import type { Connection, ParsedTransactionWithMeta } from '@solana/web3.js';
export type ChainStats = {
  cluster: 'devnet' | 'mainnet-beta';
  source: string;
  complete: boolean;
  markets: number;
  uniqueTraderWallets: number | null;
  swaps: number | null;
  volumeUsdc: string | null;
  creatorFeesUsdc: string | null;
  observed?: {
    uniqueTraderWallets: number;
    swaps: number;
    volumeUsdc: string;
    creatorFeesUsdc: string;
  };
  history: {
    successfulSignatures: number;
    missingTransactions: string[];
    marketsWithoutCreation: string[];
  };
  observedAt: string;
  setupRequired?: string;
};
export function scanMarketHistory(
  markets: { market: string }[],
  connection: Connection,
  context: { cluster: 'devnet' | 'mainnet-beta'; collateralMint: string },
): Promise<ChainStats>;
export function parseMarketTransaction(
  tx: ParsedTransactionWithMeta,
  markets: Set<string>,
  collateralMint: string,
): {
  swaps: {
    market: string;
    trader: string;
    direction: string;
    volumeRaw: bigint;
    creatorFeesRaw: bigint;
  }[];
  created: string[];
};
export function verifyResolutionTransaction(
  tx: ParsedTransactionWithMeta,
  market: string,
  creator: string,
  outcome: string,
): boolean;
