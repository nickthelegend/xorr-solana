/** Handle rules, kept apart from the API so they can be tested without the app's network layer. */
/** A handle as people type it: lowercase, no leading @. Null when there is none. */
export function cleanHandle(v: string): string {
  return v.trim().replace(/^@/, '').toLowerCase();
}

/** Why a handle would be refused, before asking the server; null when it is fine (or empty, which clears it). */
export function handleProblem(v: string): string | null {
  const h = cleanHandle(v);
  if (!h) return null;
  return /^[a-z0-9_]{3,20}$/.test(h) ? null : 'A handle is 3 to 20 letters, digits or underscores';
}
