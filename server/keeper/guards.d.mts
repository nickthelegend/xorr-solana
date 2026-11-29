import type { Connection } from '@solana/web3.js';
export const MINT: string;
export const PROGRAM: string;
export const DEVNET_GENESIS: string;
export const MAINNET_GENESIS: string;
export const DEVNET_RPC: string;
export function forkMode(env?: Record<string, string | undefined>): boolean;
export function assertLoopback(endpoint: string): string;
export function forkConfig(
  env?: Record<string, string | undefined>,
): { rpc: string; genesis: string; dir: string } | null;
export function explorerTx(signature: string, env?: Record<string, string | undefined>): string;
export function connectionFor(endpoint?: string): Connection;
export function guard(connection: Connection, mint?: string): Promise<void>;
export function assertGenesis(hash: string, env?: Record<string, string | undefined>): void;
export function assertMint(mint: string): void;
