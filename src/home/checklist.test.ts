import { describe, expect, it } from 'vitest';
import { checklistOpen, checklistSteps, type ChecklistFacts } from './checklist';

const empty: ChecklistFacts = { funded: false, trades: 0, crews: 0, agentStanding: 'none', devices: 0, web: false };

describe('the getting-started checklist', () => {
  it('starts with nothing done for an empty wallet', () => {
    const steps = checklistSteps(empty);
    expect(steps.map((s) => s.key)).toEqual(['fund', 'trade', 'crew', 'agent', 'notify']);
    expect(steps.every((s) => !s.done)).toBe(true);
    expect(checklistOpen(steps, false)).toBe(true);
  });

  it('ticks each step from its own fact', () => {
    const steps = checklistSteps({ ...empty, funded: true, trades: 1, crews: 2, agentStanding: 'live', devices: 1 });
    expect(steps.every((s) => s.done)).toBe(true);
    expect(checklistOpen(steps, false)).toBe(false);
  });

  it('never ticks a step on an unanswered or unreadable read', () => {
    const steps = checklistSteps({ funded: null, trades: null, crews: null, agentStanding: 'unreadable', devices: null, web: false });
    expect(steps.some((s) => s.done)).toBe(false);
  });

  it('counts a revoked or expired agent as limits once set', () => {
    expect(checklistSteps({ ...empty, agentStanding: 'expired' }).find((s) => s.key === 'agent')!.done).toBe(true);
  });

  it('stays shut once dismissed, and points a desktop reader to the phone for pushes', () => {
    expect(checklistOpen(checklistSteps(empty), true)).toBe(false);
    expect(checklistSteps({ ...empty, web: true }).find((s) => s.key === 'notify')!.detail).toMatch(/phone/);
  });
});
