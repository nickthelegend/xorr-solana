import { describe, expect, it } from 'vitest';
import { agentAllowance, strategySummary } from './agentSummary';

const limits = {
  dailyCapUsd: 100,
  spentTodayUsd: 20,
  remainingUsd: 80,
  revoked: false,
  granted: true,
};
describe('Agent overview uses recorded strategy and permission states', () => {
  it('keeps an empty strategy list distinct from an active strategy', () => {
    expect(strategySummary([])).toEqual({ label: undefined, total: 0, active: 0, paused: 0 });
  });
  it('features an active strategy without hiding the counts of other states', () => {
    expect(
      strategySummary([
        { label: 'Paused buy', state: 'paused' },
        { label: 'Daily buy', state: 'live' },
        { label: 'Watching', state: 'watch' },
        { label: 'Draft', state: 'draft' },
        { label: 'Ended', state: 'ended' },
      ]),
    ).toEqual({ label: 'Daily buy', total: 5, active: 2, paused: 1 });
  });
  it('does not call a paused-only roster active', () => {
    expect(strategySummary([{ label: 'Paused buy', state: 'paused' }])).toEqual({
      label: 'Paused buy',
      total: 1,
      active: 0,
      paused: 1,
    });
  });
  it('uses the stricter remaining allowance and clamps it to the cap', () => {
    expect(agentAllowance(limits, 1000)).toMatchObject({ left: 80, permission: null });
    expect(agentAllowance({ ...limits, remainingUsd: 120 }, 1000).left).toBe(100);
    expect(agentAllowance({ ...limits, remainingUsd: -20 }, 1000).left).toBe(0);
  });
  it.each([
    [{ granted: false }, 'Not granted'],
    [{ revoked: true }, 'Revoked'],
    [{ expiresAt: 1000 }, 'Expired'],
  ])('shows no spendable permission for %j', (change, permission) => {
    expect(agentAllowance({ ...limits, ...change }, 1000)).toMatchObject({ left: 0, permission });
  });
  it('does not expire an allowance before its recorded end', () => {
    expect(agentAllowance({ ...limits, expiresAt: 1001 }, 1000)).toMatchObject({
      left: 80,
      permission: null,
    });
  });
});
