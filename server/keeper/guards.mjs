/** Devnet and collateral checks are mandatory before key access or signing. */
import { Connection } from '@solana/web3.js';
import { isAbsolute } from 'node:path';
export const DEVNET_RPC = 'https://api.devnet.solana.com';
export const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
export const MAINNET_GENESIS = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
export const MINT = '3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ';
export const PROGRAM = 'GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y';
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
/**
 * Local fork rehearsal: XORR_LOCALFORK=1 with a loopback RPC and the fork's own genesis hash. Never a public cluster:
 * the fork's genesis must be stated up front, match the RPC, and be neither mainnet's nor devnet's.
 */
export function forkMode(env = process.env) {
  return env.XORR_LOCALFORK === '1';
}
export function assertLoopback(endpoint) {
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    throw new Error('keeper refuses to start or sign: local fork RPC is not a URL');
  }
  if (!['http:', 'https:'].includes(url.protocol) || !LOOPBACK.has(url.hostname))
    throw new Error('keeper refuses to start or sign: local fork RPC must be loopback (127.0.0.1 or localhost)');
  return endpoint;
}
export function forkConfig(env = process.env) {
  if (!forkMode(env)) return null;
  const rpc = env.KEEPER_RPC || env.SOLANA_RPC;
  if (!rpc) throw new Error('Setup required: KEEPER_RPC (the local fork RPC, e.g. http://127.0.0.1:8930)');
  assertLoopback(rpc);
  const genesis = env.XORR_LOCALFORK_GENESIS;
  if (!genesis) throw new Error('Setup required: XORR_LOCALFORK_GENESIS (solana genesis-hash --url <fork RPC>)');
  if (genesis === MAINNET_GENESIS || genesis === DEVNET_GENESIS)
    throw new Error('keeper refuses to start or sign: XORR_LOCALFORK_GENESIS is a public cluster, not a local fork');
  const dir = env.XORR_LOCALFORK_DIR;
  if (!dir || !isAbsolute(dir))
    throw new Error('Setup required: XORR_LOCALFORK_DIR (absolute directory outside the repo for fork keys and state)');
  return { rpc, genesis, dir };
}
export function assertGenesis(hash, env = process.env) {
  const fork = forkConfig(env);
  if (fork) {
    if (hash === MAINNET_GENESIS || hash === DEVNET_GENESIS || hash !== fork.genesis)
      throw new Error('keeper refuses to start or sign: RPC genesis is not the configured local fork');
    return;
  }
  if (hash !== DEVNET_GENESIS)
    throw new Error('keeper refuses to start or sign: RPC genesis is not Solana devnet');
}
export function assertMint(mint) {
  if (String(mint) !== MINT)
    throw new Error(`keeper refuses collateral: only devnet mUSDC ${MINT} is permitted`);
}
export function connectionFor(endpoint = forkConfig()?.rpc || process.env.KEEPER_RPC || DEVNET_RPC) {
  if (forkMode()) assertLoopback(endpoint);
  return new Connection(endpoint, {
    commitment: 'confirmed',
    disableRetryOnRateLimit: true,
    fetch: (url, options) => fetch(url, { ...options, signal: AbortSignal.timeout(20000) }),
  });
}
export async function guard(connection, mint = process.env.KEEPER_MINT || MINT) {
  assertMint(mint);
  if (forkMode()) assertLoopback(connection.rpcEndpoint);
  assertGenesis(await connection.getGenesisHash());
}
/** Explorer link for a keeper signature: public devnet, or the local fork through the explorer's custom RPC. */
export function explorerTx(signature, env = process.env) {
  const fork = forkConfig(env);
  return fork
    ? `https://explorer.solana.com/tx/${signature}?cluster=custom&customUrl=${encodeURIComponent(fork.rpc)}`
    : `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
}
