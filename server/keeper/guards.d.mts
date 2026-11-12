import type { Connection } from '@solana/web3.js';
export const MINT: string;
export const PROGRAM: string;
export const DEVNET_GENESIS: string;
export function connectionFor(endpoint?: string): Connection;
export function guard(connection: Connection, mint?: string): Promise<void>;
export function assertGenesis(hash: string): void;
export function assertMint(mint: string): void;
