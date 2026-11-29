/** Public metadata paths never cause the desk to load the signing key. */
import { readFile, open, rename, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { forkConfig } from './guards.mjs';
/**
 * Devnet keeps its files next to this module (gitignored). On a local fork (XORR_LOCALFORK=1) every key, creator,
 * funding, state and resolution file lives under $XORR_LOCALFORK_DIR/xorr-keeper/, never in the repository.
 */
const fork = forkConfig();
export const KEEPER_DIR = fork
  ? pathToFileURL(join(fork.dir, 'xorr-keeper') + '/')
  : new URL('./', import.meta.url);
export const NETWORK = fork ? 'localfork' : 'devnet';
// Kept isolated from HTTP code; only chain.mjs opens this file when the operator starts the daemon.
export const KEY_FILE = new URL('.keeper-devnet.json', KEEPER_DIR);
export const CREATOR_FILE = new URL('.creator-devnet.json', KEEPER_DIR);
export const FUNDING_FILE = new URL('.funding.json', KEEPER_DIR);
export const FUND_LOCK = new URL('.fund.lock', KEEPER_DIR);
export const STATE_DIR = new URL('state/', KEEPER_DIR);
export const RESOLUTIONS_DIR = new URL('resolutions/', KEEPER_DIR);
export async function publicCreator() {
  try {
    // The hosted devnet address never stands in for a fork's own throwaway creator.
    if (!fork && process.env.XORR_KEEPER_PUBLIC_KEY) return process.env.XORR_KEEPER_PUBLIC_KEY;
    const j = JSON.parse(await readFile(CREATOR_FILE, 'utf8'));
    if (j.cluster !== NETWORK || typeof j.publicKey !== 'string')
      throw new Error('invalid keeper public metadata');
    return j.publicKey;
  } catch (e) {
    if (e.code === 'ENOENT')
      throw new Error(
        fork
          ? 'Setup required: local fork keeper creator (run node keeper/keygen.mjs with the fork environment)'
          : 'Setup required: XORR_KEEPER_PUBLIC_KEY (provision the isolated devnet creator with npm run keeper:keygen --prefix server)',
      );
    throw e;
  }
}
export async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return fallback;
    throw e;
  }
}
export async function writePublicJson(file, value) {
  const temp = new URL(file.href + `.${process.pid}.tmp`);
  const handle = await open(temp, 'w', 0o644);
  try {
    await handle.writeFile(JSON.stringify(value, null, 2) + '\n');
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(temp, file);
}
export async function ensureDirectories() {
  await mkdir(KEEPER_DIR, { recursive: true, mode: 0o700 });
  await mkdir(STATE_DIR, { recursive: true });
  await mkdir(RESOLUTIONS_DIR, { recursive: true });
}
