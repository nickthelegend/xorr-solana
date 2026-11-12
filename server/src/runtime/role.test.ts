import { describe, expect, it } from 'vitest';
import { roleFromEnv, runsScheduler, servesApi } from './role.js';

describe('XORR_ROLE', () => {
  it('defaults to all, which is today’s one-process behaviour', () => {
    expect(roleFromEnv({})).toBe('all');
    expect(roleFromEnv({ XORR_ROLE: '  ' })).toBe('all');
  });

  it('reads api and worker, in any case', () => {
    expect(roleFromEnv({ XORR_ROLE: 'api' })).toBe('api');
    expect(roleFromEnv({ XORR_ROLE: 'Worker' })).toBe('worker');
  });

  it('refuses a typo instead of quietly starting a second scheduler', () => {
    expect(() => roleFromEnv({ XORR_ROLE: 'wroker' })).toThrow(/XORR_ROLE must be one of all, api, worker/);
  });

  it('keeps the scheduler off the api replicas, and lets SCHEDULER=off turn it off anywhere', () => {
    expect(runsScheduler('api', {})).toBe(false);
    expect(runsScheduler('worker', {})).toBe(true);
    expect(runsScheduler('all', {})).toBe(true);
    expect(runsScheduler('all', { SCHEDULER: 'off' })).toBe(false);
    expect(servesApi('worker')).toBe(false);
    expect(servesApi('api')).toBe(true);
    expect(servesApi('all')).toBe(true);
  });
});
