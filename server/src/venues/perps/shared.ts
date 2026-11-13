import { Connection, PublicKey, VersionedTransaction } from '@solana/web3.js';
import { prepareTrade } from '../../trade/pipeline.js';
import { feeLine } from '../../trade/fees.js';

export type AccountInput = { traderPdaIndex?: number; subaccountIndex?: number };
export type OpenInput = AccountInput & {
  authority?: string;
  owner?: string;
  market: string;
  side: 'long' | 'short';
  usd: number;
  leverage: number;
  slippageBps?: number;
};
export type CloseInput = AccountInput & {
  authority?: string;
  owner?: string;
  market: string;
  position?: string;
  slippageBps?: number;
};
export type TriggerInput = CloseInput & { takeProfit?: number; stopLoss?: number };
export const MAINNET_GENESIS = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';

export function walletKey(value: string | undefined, setup: string): string {
  if (!value) throw new Error(`Setup required: ${setup} (public wallet address only)`);
  let key: PublicKey;
  try {
    key = new PublicKey(value);
  } catch {
    throw new Error('invalid wallet public key');
  }
  if (!PublicKey.isOnCurve(key.toBytes())) throw new Error('wallet must be an on-curve public key');
  return key.toBase58();
}

// Only exported public configuration is consumed; no dotenv, wallet providers or key files.
const connections = new Map<string, { at: number; promise: Promise<Connection> }>();
export const PUBLIC_MAINNET_RPC = 'https://api.mainnet-beta.solana.com';
export async function mainnetConnection(variable = 'SOLANA_RPC_URL'): Promise<Connection> {
  return connectionFor(process.env[variable] || process.env.SOLANA_RPC_URL || PUBLIC_MAINNET_RPC);
}
/**
 * Program-account scans only. Some app relays carry no getProgramAccounts; the public
 * mainnet endpoint is the documented fallback and is genesis-checked like any other.
 */
export async function withScanConnection<T>(
  variable: string,
  fn: (connection: Connection) => Promise<T>,
): Promise<T> {
  const configured = process.env[variable] || process.env.SOLANA_RPC_URL;
  const endpoints = [...new Set([configured, PUBLIC_MAINNET_RPC].filter((e): e is string => !!e))];
  let failure: unknown = new Error('Mainnet RPC unavailable');
  for (const endpoint of endpoints) {
    try {
      return await fn(await connectionFor(endpoint));
    } catch (e) {
      failure = e;
    }
  }
  throw failure instanceof Error ? new Error('Mainnet program-account scan unavailable') : failure;
}
async function connectionFor(endpoint: string): Promise<Connection> {
  const hit = connections.get(endpoint);
  if (hit && Date.now() - hit.at < 60_000) return hit.promise;
  const entry = { at: Date.now(), promise: connectMainnet(endpoint) };
  connections.set(endpoint, entry);
  void entry.promise.catch(() => {
    if (connections.get(endpoint) === entry) connections.delete(endpoint);
  });
  return entry.promise;
}
async function connectMainnet(endpoint: string): Promise<Connection> {
  const c = new Connection(endpoint, {
    commitment: 'confirmed',
    disableRetryOnRateLimit: true,
    fetch: async (url, options) => {
      try {
        return await fetch(url, { ...options, signal: AbortSignal.timeout(20_000) });
      } catch {
        throw new Error('Mainnet RPC unavailable');
      } // URLs may contain credentials.
    },
  });
  let genesis: string;
  try {
    genesis = await c.getGenesisHash();
  } catch {
    throw new Error('Mainnet RPC unavailable');
  }
  if (genesis !== MAINNET_GENESIS) throw new Error('Perps require Solana mainnet-beta RPC');
  return c;
}

export function assertUnsigned(transaction: VersionedTransaction, owner: string): void {
  if (
    transaction.message.staticAccountKeys[0]?.toBase58() !== owner ||
    transaction.message.header.numRequiredSignatures !== 1 ||
    transaction.signatures.some((s) => s.some((b) => b !== 0))
  ) {
    throw new Error(
      'Venue must return an unsigned transaction with only the owner as signer and payer',
    );
  }
}

export async function prepareUnsigned(
  transaction: VersionedTransaction,
  owner: string,
  rpcVariable: string,
  options: { computeMargin?: number } = {},
) {
  assertUnsigned(transaction, owner);
  const conn = await mainnetConnection(rpcVariable);
  // Common CU/priority-fee estimation and final sigVerify:false simulation, before wallet signing.
  const prepared = await prepareTrade({
    transaction,
    conn,
    mainnet: true,
    fee: feeLine(0, '0', null, 'not_applied'),
    ...(options.computeMargin ? { computeMargin: options.computeMargin } : {}),
  });
  return {
    ...prepared,
    unsignedTx: prepared.transaction,
    signWith: owner,
    signing: 'external' as const,
    cluster: 'mainnet-beta' as const,
  };
}

export function slippage(value = 100): number {
  if (!Number.isInteger(value) || value < 0 || value > 1000)
    throw new Error('slippageBps must be an integer from 0 to 1000');
  return value;
}

export function triggers(
  input: { takeProfit?: number; stopLoss?: number },
  side: 'long' | 'short',
  mark: number,
) {
  if (!Number.isFinite(mark) || mark <= 0) throw new Error('invalid current mark price');
  if (input.takeProfit == null && input.stopLoss == null)
    throw new Error('takeProfit or stopLoss is required');
  const result: {
    requestType: 'tp' | 'sl';
    triggerPrice: string;
    receiveToken: 'USDC';
    entirePosition: true;
  }[] = [];
  for (const [kind, price] of [
    ['tp', input.takeProfit],
    ['sl', input.stopLoss],
  ] as const) {
    if (price == null) continue;
    if (
      !Number.isFinite(price) ||
      price <= 0 ||
      ((kind === 'tp') === (side === 'long') ? price <= mark : price >= mark)
    ) {
      throw new Error(`invalid ${kind} price for ${side} position at current mark`);
    }
    result.push({
      requestType: kind,
      triggerPrice: String(price),
      receiveToken: 'USDC',
      entirePosition: true,
    });
  }
  return result;
}
