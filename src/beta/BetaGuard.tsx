/**
 * Takes a signed-in person who needs an invite code to `/beta`, from wherever they are.
 *
 * Asks `/beta/me` once per sign-in, so a gated account lands on the code screen before the first screen has fanned out
 * its reads, and also listens for the `beta_required` refusal `api.ts` records, for the case where the gate is turned
 * on while the app is open. With the gate off `/beta/me` says so and nothing happens. A failed check is left alone: the
 * screens' own reads will meet the gate if it is on, and a network blip must not send anyone to the code screen.
 *
 * Mounted at the root, after the navigator, like the other guards that navigate.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { router, usePathname } from 'expo-router';
import { useAuth } from '@/auth/useAuth';
import { beta } from '@/data/beta';
import { betaRequired, clearBetaRequired, noteBetaRequired, openWhileGated, subscribeBetaRequired } from './gate';

export function BetaGuard() {
  const path = usePathname();
  const { ready, authenticated } = useAuth();
  const required = useSyncExternalStore(subscribeBetaRequired, betaRequired, betaRequired);
  const asked = useRef(false);

  useEffect(() => {
    if (!ready) return;
    if (!authenticated) {
      asked.current = false;
      clearBetaRequired();
      return;
    }
    if (asked.current) return;
    asked.current = true;
    beta.me().then(
      (me) => (me.gate && !me.member ? noteBetaRequired() : clearBetaRequired()),
      () => undefined,
    );
  }, [ready, authenticated]);

  useEffect(() => {
    if (required && authenticated && !openWhileGated(path)) router.replace('/beta');
  }, [required, authenticated, path]);

  return null;
}
