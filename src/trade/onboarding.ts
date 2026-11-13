/** The onboarding routes (see onboardingSteps.ts for what they answer and how the phone reads it). */
import { api } from '@/data/api';
import type { BuiltStep, OnboardingStep, VenueOnboarding } from './onboardingSteps';

export * from './onboardingSteps';

export const onboardingApi = {
  venue: (venue: string, owner: string, usd?: number) =>
    api.get<VenueOnboarding>(
      `/perps/${encodeURIComponent(venue)}/onboarding?${new URLSearchParams({ owner, ...(usd ? { usd: String(usd) } : {}) })}`,
    ),
  /** Calls the step's own build route; the server simulates the transaction before answering. */
  build: (step: OnboardingStep) => {
    if (!step.build) throw new Error('This step has no build route.');
    return api.post<BuiltStep>(step.build.path, step.build.body);
  },
  sendCosigned: (tradeId: string, transaction: string) =>
    api.post<{ status: 'submitted' | 'rejected' | 'unknown'; signature: string | null; message: string }>(
      '/trade/cosigned/send',
      { tradeId, transaction },
    ),
};
