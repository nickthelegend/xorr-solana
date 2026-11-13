/**
 * Which bearer a request carries. Pure, so the choice is unit-tested (token.test.ts).
 *
 * A developer session (`xorr-dev.<base58 address>`, see `server/src/auth/devSession.ts`) stands in for Privy only when
 * this build allows one; anywhere else the Privy access token is the only credential. The server accepts the dev form
 * only with XORR_DEV_AUTH=1, off mainnet and outside production, so a stray dev address in storage is never a key.
 */

export const DEV_PREFIX = "xorr-dev.";
const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isSolanaAddress(a: string | null | undefined): a is string {
  return typeof a === "string" && SOLANA_ADDRESS.test(a);
}

/**
 * A developer session is allowed in a development build with NEXT_PUBLIC_XORR_DEV_AUTH=1. A production build (`next
 * build`, for measuring and screenshots) allows one only when it also sets NEXT_PUBLIC_XORR_DEV_AUTH_LOCAL_BUILD=1 AND
 * talks to an executor on this machine, so no deployed build can offer it; the executor refuses it anyway off a local
 * chain.
 */
export function devAuthAllowed(env: { flag?: string; nodeEnv?: string; localBuild?: string; apiUrl?: string }): boolean {
  if (env.flag !== "1") return false;
  if (env.nodeEnv !== "production") return true;
  let host = "";
  try {
    host = new URL(env.apiUrl ?? "").hostname;
  } catch {
    host = "";
  }
  return env.localBuild === "1" && (host === "localhost" || host === "127.0.0.1");
}

export function chooseBearer(o: {
  devAllowed: boolean;
  devAddress: string | null;
  privyToken: string | null;
}): string | null {
  if (o.devAllowed && isSolanaAddress(o.devAddress)) return `${DEV_PREFIX}${o.devAddress}`;
  return o.privyToken && o.privyToken.length > 0 ? o.privyToken : null;
}
