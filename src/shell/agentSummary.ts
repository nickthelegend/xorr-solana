import type { Strategy } from '@/data/types';
import type { Limits } from '@/data/system';

/** A bounded overview; the complete strategy list stays in Advanced. */
export function strategySummary(strategies: readonly Pick<Strategy, 'label' | 'state'>[]) {
  const active = strategies.filter((s) => s.state === 'live' || s.state === 'watch');
  return {
    label: active[0]?.label ?? strategies[0]?.label,
    total: strategies.length,
    active: active.length,
    paused: strategies.filter((s) => s.state === 'paused').length,
  };
}

/** Never call a revoked, expired or never-granted allowance spendable. */
export function agentAllowance(limits: Limits, now: number) {
  const expired = limits.expiresAt !== undefined && limits.expiresAt <= now;
  return {
    left:
      limits.granted === false || limits.revoked || expired
        ? 0
        : Math.min(Math.max(0, limits.dailyCapUsd), Math.max(0, limits.remainingUsd)),
    permission:
      limits.granted === false
        ? 'Not granted'
        : limits.revoked
          ? 'Revoked'
          : expired
            ? 'Expired'
            : null,
  };
}
