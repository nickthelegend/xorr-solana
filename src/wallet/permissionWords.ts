/**
 * The permission in words (2026-11-13: lifted out of `app/delegation.tsx` for the desktop page too): how far off its
 * expiry is, its dollars without cents they do not have, and a venue spelled the way its owner spells it.
 */
import { money, shortAddress, when } from '@/format';
import type { Delegation } from '@/data/types';

/**
 * How far off the expiry is, in words — and in the past tense once it has passed.
 *
 * This was a signed day count, so an expired grant read "· -3 days": an ASCII hyphen standing in for
 * a minus, on a duration nobody says with a sign. Days are floored, hours take over on the last day,
 * and a passed expiry says how long ago.
 */
export function expiryPhrase(expiresAt: number, now: number): string {
  const ms = Math.abs(expiresAt - now);
  const days = Math.floor(ms / 86_400_000);
  const hours = Math.floor(ms / 3_600_000);
  const span =
    days >= 1
      ? `${days} ${days === 1 ? 'day' : 'days'}`
      : hours >= 1
        ? `${hours} ${hours === 1 ? 'hour' : 'hours'}`
        : undefined;
  if (expiresAt > now) return span ? `In ${span}` : 'In under an hour';
  return span ? `Expired ${span} ago` : 'Expired just now';
}

/** Dollars without cents they do not have: a $100 cap reads "$100", what is left of it "$71.37". */
export function dollars(n: number): string {
  return money(n, { fractionDigits: Number.isInteger(n) ? 0 : 2 });
}

/**
 * A venue as a person reads it (2026-09-25).
 *
 * The grant names venues by key — `jupiter` on Solana, a router address on Base — and the card printed the key: a
 * lower-case "jupiter" under a heading in capitals. A venue this build knows is spelled the way its owner spells it
 * and an address is shortened; anything else is shown as it came, as `fillVenue.ts` does, rather than guessed at.
 */
const VENUE_NAMES: Readonly<Record<string, string>> = { jupiter: 'Jupiter' };
export function venueName(venue: string): string {
  const known = VENUE_NAMES[venue.trim().toLowerCase()];
  if (known) return known;
  return venue.length > 20 ? shortAddress(venue) : venue;
}

/**
 * One grant's state, read the way Safety reads it so the two never describe one grant differently: stopped, expired,
 * disconnected (a key the bot no longer signs with) or live, the sentence that says what it allows, and what is left of
 * today's cap where the executor reported what was spent.
 */
export function permissionView(data: Delegation | null | undefined, now: number) {
  const stale = data?.delegateIsCurrent === false;
  const expired = data ? data.expiresAt <= now : false;
  /** The bot can spend under this grant right now. Anything else is red, whichever way it stopped. */
  const live = !!data && !data.revoked && !expired && !stale;

  // Safety's words for the same four states, so the two screens never describe one grant differently.
  const state = !data
    ? '—'
    : data.revoked
      ? 'Stopped'
      : expired
        ? 'Expired'
        : stale
          ? 'Disconnected'
          : 'Live';

  /*
   * What is left of today's cap, only where `/delegation` already says what was spent — an executor older than
   * `spentTodayUsd` leaves the row out rather than implying the whole cap is free. Nothing is left under a grant that
   * has stopped or run out, so it is not offered there either.
   */
  const leftToday =
    data && !data.revoked && !expired && typeof data.spentTodayUsd === 'number' && Number.isFinite(data.spentTodayUsd)
      ? Math.max(0, data.dailyCapUsd - data.spentTodayUsd)
      : undefined;

  /** The grant in one sentence. Its cap is the person's money and hides while balances are hidden; the date does not. */
  const summary = !data
    ? ''
    : data.revoked
      ? 'Stopped. The bot can’t spend anything under this permission.'
      : expired
        ? `Ended ${when(data.expiresAt, now)}. The bot can’t spend anything under it.`
        : stale
          ? /*
             * The whole reason this state is rendered. Everything else about this grant looks healthy, and it
             * cannot be used.
             */
            'It names a key the bot no longer signs with, so every order it tries is refused. Nothing else about it is wrong.'
          : `The bot may spend up to ${dollars(data.dailyCapUsd)} a day until ${when(data.expiresAt, now)}.`;

  return { stale, expired, live, state, leftToday, summary };
}
