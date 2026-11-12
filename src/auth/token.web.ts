import { devToken } from './devSession';
import { getAccessToken } from '@privy-io/react-auth';

/** The Privy access token the executor verifies on every request. */
export async function accessToken(): Promise<string | null> {
  // A developer session, in a dev build that allows one, stands in for Privy (devSession.ts).
  const dev = devToken();
  if (dev) return dev;
  return getAccessToken().catch(() => null);
}
