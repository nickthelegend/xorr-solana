import { describe, expect, it } from 'vitest';
import { ApiError } from '@/data/apiError';
import { nextStep, onboardingFrom, remaining, stepAction, stepState, stepsLeft, type OnboardingStep } from './onboardingSteps';

const step = (id: string, kind: OnboardingStep['kind'], done: boolean): OnboardingStep => ({
  id,
  kind,
  done,
  title: id,
  detail: '',
});
// Phoenix for a wallet that holds SOL and USDC but has no trader account (live shape, 2026-11-13).
const phoenix = [
  step('fund_sol', 'wallet', true),
  step('register', 'build', false),
  step('activate', 'venue', false),
  step('subaccount', 'venue', false),
  step('deposit', 'build', false),
  step('fund_usdc', 'wallet', true),
];

describe('perps venue onboarding on the phone', () => {
  it('the path starts at the first step not done, and keeps the venue’s order', () => {
    expect(nextStep(phoenix)?.id).toBe('register');
    expect(remaining(phoenix).map((s) => s.id)).toEqual(['register', 'activate', 'subaccount', 'deposit']);
    expect(stepState(phoenix, phoenix[0]!)).toBe('done');
    expect(stepState(phoenix, phoenix[1]!)).toBe('now');
    expect(stepState(phoenix, phoenix[4]!)).toBe('later');
    expect(stepsLeft(phoenix)).toBe('4 steps');
    expect(stepsLeft([step('deposit', 'venue', false)])).toBe('1 step');
  });

  it('every kind of step has a way forward', () => {
    expect(stepAction(step('fund_sol', 'wallet', false), 'Phoenix')).toBe('Add SOL');
    expect(stepAction(step('fund_usdc', 'wallet', false), 'Phoenix')).toBe('Add funds');
    expect(stepAction(step('activate', 'venue', false), 'Phoenix')).toBe('Open Phoenix');
    expect(stepAction(step('register', 'build', false), 'Phoenix')).toBe('Prepare registration');
    expect(stepAction(step('deposit', 'build', false), 'Velocity')).toBe('Prepare deposit');
  });

  it('reads the 409 an open answers when the wallet is not set up, and nothing else', () => {
    const body = { error: 'Venue onboarding required', needs: 'onboarding', venue: 'phoenix', state: 'needs_registration', steps: phoenix };
    expect(onboardingFrom(new ApiError(409, '409', body))).toMatchObject({ venue: 'phoenix', canOpen: false, steps: phoenix });
    expect(onboardingFrom(new ApiError(409, '409', { error: 'conflict' }))).toBeNull();
    expect(onboardingFrom(new ApiError(400, '400', body))).toBeNull();
    expect(onboardingFrom(new Error('409'))).toBeNull();
  });
});
