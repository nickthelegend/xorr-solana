/**
 * Closed beta, on the client: whether the executor has said this account needs an invite code, and what a typed code
 * looks like.
 *
 * Recorded once for the whole app, the way `auth/reauth.ts` records a finished session. With the gate on, every read a
 * non-member makes is refused with the same 403 `beta_required`, and six screens drawing that refusal as six errors is
 * the wrong answer: there is one thing to do, and it is on one screen. `api.ts` notes it here as the refusal passes, and
 * `BetaGuard` takes the person to `/beta`. With the gate off the executor never sends it, and nothing here changes
 * anything.
 *
 * Pure, so it is tested without the Expo runtime `api.ts` pulls in.
 */

type Listener = () => void;

let required = false;
const listeners = new Set<Listener>();

/** The executor answered `beta_required`. Idempotent: many screens learning it at once is one event. */
export function noteBetaRequired(): void {
  if (required) return;
  required = true;
  for (const l of listeners) l();
}

/** A code was redeemed, or the executor says this account is in. */
export function clearBetaRequired(): void {
  if (!required) return;
  required = false;
  for (const l of listeners) l();
}

export function betaRequired(): boolean {
  return required;
}

export function subscribeBetaRequired(l: Listener): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Testing only. */
export function resetBetaRequired(): void {
  required = false;
  listeners.clear();
}

/** Is this refusal the beta gate? Read off the body, as `api.ts` parsed it. */
export function isBetaRefusal(status: number, body: unknown): boolean {
  return status === 403 && (body as { error?: unknown } | null | undefined)?.error === 'beta_required';
}

/**
 * Screens a person waiting for a code may still open: the code screen itself, the way to tell us something is wrong,
 * whether the service is up, and the legal pages they agreed to.
 */
const OPEN_WHILE_GATED = ['/beta', '/feedback', '/service-status', '/legal'];

export function openWhileGated(path: string): boolean {
  const bare = path.split('?')[0] ?? path;
  return OPEN_WHILE_GATED.some((p) => bare === p || bare.startsWith(`${p}/`));
}

// ---------------------------------------------------------------------------------------------------------------------
// Codes, as `server/src/beta/codes.ts` makes them

export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 10;

/** What a person typed or pasted, cleaned the way the server reads it: case, spaces and dashes forgiven. */
export function cleanCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, '').slice(0, 20);
}

/** Is this, cleaned, the shape of a code? Unknown characters are not guessed at; the server would refuse them. */
export function looksLikeCode(input: string): boolean {
  const bare = cleanCode(input);
  return bare.length === CODE_LENGTH && [...bare].every((ch) => CODE_ALPHABET.includes(ch));
}

/** `ABCDE-FGHJK`, as the code is shown and shared. */
export function formatCode(input: string): string {
  const bare = cleanCode(input);
  return bare.length > 5 ? `${bare.slice(0, 5)}-${bare.slice(5)}` : bare;
}

/**
 * The first code-shaped thing in a pasted message, so "Join me on XORR, my code is ABCDE-FGHJK" pastes as the code.
 * Undefined when there is none.
 */
export function codeIn(text: string): string | undefined {
  const m = text.toUpperCase().match(/[A-Z2-9]{5}-?[A-Z2-9]{5}/g);
  return m?.map(cleanCode).find(looksLikeCode);
}

export type RedeemProblem = 'invalid' | 'used_up' | 'expired' | 'revoked' | 'too_many' | 'other';

/** What a refused redeem means, from the error id the server sent. */
export function redeemProblem(status: number, body: unknown): RedeemProblem {
  const error = (body as { error?: unknown } | null | undefined)?.error;
  if (status === 429) return 'too_many';
  if (error === 'invalid_code') return 'invalid';
  if (error === 'code_used_up') return 'used_up';
  if (error === 'code_expired') return 'expired';
  if (error === 'code_revoked') return 'revoked';
  return 'other';
}

export const REDEEM_COPY: Record<Exclude<RedeemProblem, 'other'>, string> = {
  invalid: 'That code isn’t one of ours. Check it and try again.',
  used_up: 'That code has already been used. Ask your friend for another.',
  expired: 'That code has expired. Ask for a fresh one.',
  revoked: 'That code was turned off. Ask for a fresh one.',
  too_many: 'Too many tries. Wait a few minutes and try again.',
};

/** Invite message for the share sheet. Plain, and the code is the only thing in it that matters. */
/** What "Share XORR" sends while the beta is open and no code is needed. */
export function openInviteMessage(): string {
  return 'Join me on XORR: stocks, perps, predictions and memes in one Solana app. It’s open right now, no code needed: https://xorr.finance';
}

export function inviteMessage(code: string): string {
  return `Join me on XORR. It’s in closed beta, and this invite code gets you in: ${formatCode(code)}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Feedback

export const FEEDBACK_LIMIT = 2000;

export type FeedbackKind = 'bug' | 'idea' | 'other';

/** Why this message cannot be sent yet, or undefined when it can. */
export function feedbackProblem(text: string): string | undefined {
  const t = text.trim();
  if (!t) return 'Write something first.';
  if (t.length > FEEDBACK_LIMIT) return `Keep it under ${FEEDBACK_LIMIT.toLocaleString('en-US')} characters.`;
  return undefined;
}
