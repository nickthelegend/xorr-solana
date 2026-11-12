/** Public metadata paths never cause the desk to load the signing key. */
import { readFile, open, rename, mkdir } from 'node:fs/promises';
// Kept isolated from HTTP code; only chain.mjs opens this file when the operator starts the daemon.
export const KEY_FILE = new URL('.keeper-devnet.json', import.meta.url);
export const CREATOR_FILE = new URL('.creator-devnet.json', import.meta.url);
export const FUNDING_FILE = new URL('.funding.json', import.meta.url);
export const STATE_DIR = new URL('state/', import.meta.url);
export const RESOLUTIONS_DIR = new URL('resolutions/', import.meta.url);
export async function publicCreator() {
  try {
    if (process.env.XORR_KEEPER_PUBLIC_KEY) return process.env.XORR_KEEPER_PUBLIC_KEY;
    const j = JSON.parse(await readFile(CREATOR_FILE, 'utf8'));
    if (j.cluster !== 'devnet' || typeof j.publicKey !== 'string')
      throw new Error('invalid keeper public metadata');
    return j.publicKey;
  } catch (e) {
    if (e.code === 'ENOENT')
      throw new Error(
        'Setup required: XORR_KEEPER_PUBLIC_KEY (provision the isolated devnet creator with npm run keeper:keygen --prefix server)',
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
  await mkdir(STATE_DIR, { recursive: true });
  await mkdir(RESOLUTIONS_DIR, { recursive: true });
}
