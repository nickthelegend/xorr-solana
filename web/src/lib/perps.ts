/**
 * Perps routing, as `server/src/venues/perps/README.md` ("For the web app") describes it. Pure (perps.test.ts).
 *
 * `GET /perps/quote?...&owner=` ranks every venue by entry price including fee; each alternative carries that wallet's
 * onboarding on the venue. An open the venue cannot take yet answers 409 `{ needs: 'onboarding', venue, steps }`.
 * Neither is a dead end: the steps are shown as what to do next.
 */

export type OnboardingStep = {
  id: string;
  title: string;
  detail: string;
  done: boolean;
  kind: "build" | "wallet" | "venue" | string;
  build?: { method: "POST"; path: string; body: Record<string, unknown> };
  url?: string;
};

export type Onboarding = {
  venue: string;
  needs?: "onboarding";
  canOpen: boolean;
  state?: string;
  steps: OnboardingStep[];
};

export type PerpQuote = {
  entryPrice?: number;
  fee?: number | null;
  notionalUsd?: number;
  liquidationPrice?: number | null;
  collateralNote?: string;
  feeBasis?: string;
};

export type VenueQuote = {
  venue: string;
  ok: boolean;
  transport?: string;
  onboarding?: Onboarding | null;
  quote?: PerpQuote | null;
  error?: string;
  effectiveEntry?: number;
};

export type PerpCompare = {
  best: VenueQuote | null;
  bestReady?: VenueQuote | null;
  alternatives: VenueQuote[];
  basis?: string;
};

/**
 * `ready` is the server saying this wallet can open there now (`onboarding.canOpen`); `needsSetup` is it saying it
 * cannot. A quote without an onboarding record says neither, and is shown as quoted only.
 */
export type RankedVenue = VenueQuote & { rank: number | null; ready: boolean; needsSetup: boolean; best: boolean; bestReady: boolean };

/** Every venue once, quoted ones first by effective entry (cheapest for a long, richest for a short), failures last. */
export function rankVenues(c: PerpCompare, side: "long" | "short"): RankedVenue[] {
  const all = new Map<string, VenueQuote>();
  for (const v of [c.best, c.bestReady, ...c.alternatives]) if (v && !all.has(v.venue)) all.set(v.venue, v);
  const entry = (v: VenueQuote) => v.effectiveEntry ?? v.quote?.entryPrice ?? null;
  const quoted = [...all.values()].filter((v) => v.ok && entry(v) != null);
  quoted.sort((a, b) => (side === "long" ? entry(a)! - entry(b)! : entry(b)! - entry(a)!));
  const failed = [...all.values()].filter((v) => !(v.ok && entry(v) != null));
  return [...quoted, ...failed].map((v, i) => ({
    ...v,
    rank: i < quoted.length ? i + 1 : null,
    ready: v.ok && v.onboarding?.canOpen === true,
    needsSetup: v.onboarding != null && !v.onboarding.canOpen,
    best: c.best?.venue === v.venue,
    bestReady: c.bestReady?.venue === v.venue,
  }));
}

/** The onboarding a 409 refusal carries, or null when the body is something else. */
export function onboardingFrom(body: unknown): Onboarding | null {
  const b = body as Partial<Onboarding> | null | undefined;
  if (!b || b.needs !== "onboarding" || typeof b.venue !== "string" || !Array.isArray(b.steps)) return null;
  return { venue: b.venue, needs: "onboarding", canOpen: b.canOpen === true, state: b.state, steps: b.steps };
}

/** The first step still to do. */
export function nextStep(o: Onboarding): OnboardingStep | null {
  return o.steps.find((s) => !s.done) ?? null;
}
