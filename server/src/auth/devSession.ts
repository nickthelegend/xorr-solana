/**
 * Developer sign-in, for building the signed-in screens on a local or test chain without a Privy account.
 *
 * A bearer of the form `xorr-dev.<solana address>` is accepted as that address's own user ONLY when all three hold:
 *   - `XORR_DEV_AUTH=1` is set on this server,
 *   - `NODE_ENV` is not `production`,
 *   - `XORR_CHAIN` is not a mainnet (`solana-mainnet`, `base`).
 * Anywhere else the same bearer is just an invalid Privy token. The user it makes owns nothing but that address, and the
 * address cannot sign anything here: it only lets screens read and write the caller's own app data.
 */
import type { AuthedUser } from './privy.js';

const PREFIX = 'xorr-dev.';
const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const MAINNETS = new Set(['solana-mainnet', 'base']);

export function devAuthEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return (
    env.XORR_DEV_AUTH === '1' &&
    env.NODE_ENV !== 'production' &&
    !MAINNETS.has(env.XORR_CHAIN ?? 'localnet')
  );
}

export function devUserFor(bearer: string | undefined, env: NodeJS.ProcessEnv = process.env): AuthedUser | undefined {
  if (!bearer?.startsWith(PREFIX) || !devAuthEnabled(env)) return undefined;
  const address = bearer.slice(PREFIX.length);
  if (!SOLANA_ADDRESS.test(address)) return undefined;
  return {
    userId: `did:xorr-dev:${address}`,
    walletAddress: address,
    wallets: [{ address, embedded: true, chain: 'solana' }],
    email: 'developer@xorr.local',
  };
}
