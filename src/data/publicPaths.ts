/**
 * Which executor routes can be called without a session.
 *
 * Mirrors `publicSurface` in `server/src/auth/middleware.ts`, and `src/data/publicPaths.live.test.ts`
 * fails if the two drift — the same arrangement `tradable.ts` has with the token registry, for the
 * same reason: a second copy of a fact is fine as long as something notices when it stops matching.
 *
 * It exists because the client was firing authenticated requests before it had a token. Every
 * signed-out load of the home screen produced three 401s in the console — genuine errors, caused
 * by us asking a question we already knew we could not answer.
 */
export const PUBLIC_PATHS: readonly string[] = [
  '/health',
  // The executor's load-balancer probes (server/src/routes/probes.ts).
  '/livez',
  '/readyz',
  '/metrics',
  '/verify',
  '/basename',
  '/market/quotes',
  '/market/sparklines',
  '/market/ohlc',
  '/market/symbols',
  /*
   * Public on the server all along and missing here, so every logo request waited for the session
   * first — a second on a cold start, measured, before a single mark could draw.
   */
  '/market/logos',
  '/market/tradable',
  '/market/watchable',
  '/market/stocks',
  '/market/stocks/history',
  '/market/xstocks',
  '/market/crosscheck',
  /*
   * Public on the server since it shipped, and missing here until 2026-09-22.
   *
   * The server's own note says gating it would mean "a signed-out visitor sees an asset screen with
   * a price, a chart and no mention of the corporate action that is about to restate every unit of
   * it" — which is exactly what this omission caused, from the other side.
   */
  '/market/corporate-action',
  '/market/futures',
  /*
   * The pre-IPO catalogue and the research book, public on the server and missed here (2026-09-22).
   *
   * The cost of missing one is not a slow request, it is a wrong screen: `api.get` throws
   * `NotSignedIn` BEFORE the network when a path is not on this list, and `ErrorState` renders that
   * as "Sign in to see this." So the hosted Pre-IPO screen asked a signed-out visitor to log in to
   * see data that needs no login, and no network request was made for anyone to notice.
   */
  '/market/preipo',
  '/yield/supply',
  '/deposit/moonpay/config',
  '/deposit/moonpay/webhook',
  // The app's chain calls, relayed so the RPC key stays on the server (server/src/routes/rpcRelay.ts).
  '/rpc',
  '/predict/ours',
  '/predict/stats',
  '/predict/resolutions',
  /** Market reads for browsing Trade signed out: venue lists, market lists, price quotes, meme feeds. No user data. */
  '/perps/venues',
  '/perps/markets',
  '/perps/quote',
  '/predict/venues',
  '/predict/categories',
  '/memes/feed',
  /** Strategy Market listings: public stats and forward records, no rules and no user data. */
  '/market/strategies',
  /** XORR over MCP (2026-11-22): read-only tools for AI agents over the same public reads (server/src/mcp/routes.ts). */
  '/mcp',
  /** The luck check (2026-11-22): arithmetic on numbers the caller sends; no data, no user. */
  '/market/luck-check',
];

export const PUBLIC_PREFIXES: readonly string[] = [
  '/perp/',
  '/strategies/library',
  '/predict/resolutions/',
];

/**
 * Market reads under a venue or token id. Positions, balances, onboarding and every write stay behind a session:
 * these match only the public, wallet-free read routes.
 */
export const PUBLIC_PATTERNS: readonly RegExp[] = [
  /^\/perps\/[a-z0-9-]+\/(markets|mark|funding|quote)$/,
  // pm-AMM only: Jupiter's events are region-gated by the venue and stay behind a session.
  /^\/predict\/pmamm\/(markets|markets\/[^/]+|categories|compliance|prices|quote)$/,
  /^\/memes\/tokens\/[^/]+(\/safety)?$/,
  /^\/memes\/pools\/[^/]+\/chart$/,
  // A listing's public detail and its verifier; subscribing stays behind a session.
  /^\/market\/strategies\/[^/]+(\/verify)?$/,
];

/** Does this path need a session? Query strings are ignored; the server routes on the path. */
export function isPublicPath(path: string): boolean {
  const bare = path.split('?')[0] ?? path;
  return (
    PUBLIC_PATHS.includes(bare) ||
    PUBLIC_PREFIXES.some((p) => bare.startsWith(p)) ||
    PUBLIC_PATTERNS.some((r) => r.test(bare))
  );
}
