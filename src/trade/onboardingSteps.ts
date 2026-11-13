/**
 * Perps venue onboarding on the phone (2026-11-13): what a venue still needs before this wallet can open on it, read
 * from the server's live checks (server/src/venues/perps/README.md, "Onboard instead of dead-ending").
 *
 * The order sheet shows the best venue the wallet can open on now first, and for a venue that is not ready, the steps
 * as one guided path: the next one to do, with the way to do it — a deposit for a balance the wallet must hold, the
 * venue's own page for a step only the venue does, and a transaction XORR builds and the wallet signs for the rest.
 */
import { ApiError } from '@/data/apiError';

export type OnboardingStep = {
  id: string;
  title: string;
  detail: string;
  done: boolean;
  kind: 'build' | 'wallet' | 'venue';
  build?: { method: 'POST'; path: string; body: Record<string, unknown> };
  url?: string;
};

export type VenueOnboarding = {
  venue: string;
  needs: 'onboarding' | null;
  canOpen: boolean;
  state: string;
  steps: OnboardingStep[];
  wallet?: { sol: number; usdc: number; usdt: number };
};

/** One venue in an owner-aware comparison. */
export type ReadyAlternative = {
  venue: string;
  ok: boolean;
  transport?: 'wallet' | 'venue-cosigned' | 'message' | 'keeper-order';
  onboarding?: VenueOnboarding | null;
  quote: { entryPrice: number; fee: number; liquidationPrice: number | null; liquidationBasis: string; platformFee: { display: string } } | null;
};

/** What a built onboarding step returns: an unsigned or venue co-signed transaction to review and sign. */
export type BuiltStep = {
  tradeId?: string;
  signing?: 'external' | 'cosigned';
  transaction?: string;
  unsignedTx?: string;
  signWith?: string;
  computeUnits?: number;
  unitsConsumed?: number;
  message?: string;
  expiresAt?: number;
};

/** The steps left, in the order the venue gives them. */
export function remaining(steps: readonly OnboardingStep[]): OnboardingStep[] {
  return steps.filter((s) => !s.done);
}

/** The step to do next: the first one not done. */
export function nextStep(steps: readonly OnboardingStep[]): OnboardingStep | undefined {
  return steps.find((s) => !s.done);
}

/** Where a step is in the path: done, the one to do now, or one after it. */
export function stepState(steps: readonly OnboardingStep[], step: OnboardingStep): 'done' | 'now' | 'later' {
  if (step.done) return 'done';
  return nextStep(steps)?.id === step.id ? 'now' : 'later';
}

/** What the button on a step says. */
export function stepAction(step: OnboardingStep, venueLabel: string): string {
  if (step.kind === 'wallet') return /sol/i.test(step.id) ? 'Add SOL' : 'Add funds';
  if (step.kind === 'venue') return `Open ${venueLabel}`;
  return /register/.test(step.id) ? 'Prepare registration' : /deposit/.test(step.id) ? 'Prepare deposit' : 'Prepare';
}

/** "2 steps" / "1 step": how much is left, said plainly. */
export function stepsLeft(steps: readonly OnboardingStep[]): string {
  const n = remaining(steps).length;
  return `${n} step${n === 1 ? '' : 's'}`;
}

/**
 * The 409 an open answers when the wallet is not set up on the venue: `{ needs: 'onboarding', venue, steps }`. Any
 * other failure is not this one.
 */
export function onboardingFrom(e: unknown): VenueOnboarding | null {
  if (!(e instanceof ApiError) || e.status !== 409) return null;
  const body = e.body as Partial<VenueOnboarding> | undefined;
  if (!body || body.needs !== 'onboarding' || typeof body.venue !== 'string' || !Array.isArray(body.steps)) return null;
  return {
    venue: body.venue,
    needs: 'onboarding',
    canOpen: false,
    state: typeof body.state === 'string' ? body.state : 'needs_onboarding',
    steps: body.steps as OnboardingStep[],
  };
}
