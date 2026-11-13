/**
 * Sign-in failures in words a person can act on. Privy answers "Origin not allowed" (HTTP 403) when the page's origin
 * is not in the Privy app's allowed origins, which only an owner of the Privy app can change in its dashboard.
 */
export function signInMessage(e: unknown, origin: string): string {
  const raw = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  if (/origin not allowed|not an allowed origin|allowed origins|frame-ancestors/i.test(raw))
    return `Privy refused sign-in from ${origin}: it is not in the allowed origins of XORR's Privy app. An owner of that Privy app has to add ${origin} under the app's allowed domains in the Privy dashboard; until then, use Developer sign-in on a local chain.`;
  return raw || "Sign-in failed.";
}
