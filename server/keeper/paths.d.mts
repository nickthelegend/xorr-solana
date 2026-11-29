export const KEEPER_DIR: URL;
export const NETWORK: 'devnet' | 'localfork';
export const STATE_DIR: URL;
export const RESOLUTIONS_DIR: URL;
export function publicCreator(): Promise<string>;
export function readJson(file: URL, fallback: unknown): Promise<unknown>;
