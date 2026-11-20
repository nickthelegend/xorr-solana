/**
 * The copy flow's plan (2026-11-20): Copy → Limits → Review → Copied are separate screens, so what was chosen travels
 * in the route's params. Pure, so the round trip and the limits it becomes are tested once.
 */
import type { Limits } from './api';

export type CopyPlan = {
  id: string;
  /** One of your hired agents copies it; null is you, approving each signal. */
  agentId: string | null;
  amount: number;
  perTrade: number | null;
  /** Stop copying once down this share of the amount. */
  stopPct: number | null;
  auto: boolean;
  maxLev: number | null;
};

type Params = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const num = (v: string | string[] | undefined): number | null => {
  const s = one(v);
  if (s === undefined || s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
};

export function planToParams(p: Partial<CopyPlan> & { id: string }): Record<string, string> {
  const out: Record<string, string> = { id: p.id };
  if (p.agentId) out.agent = p.agentId;
  if (p.amount) out.amount = String(p.amount);
  if (p.perTrade) out.perTrade = String(p.perTrade);
  if (p.stopPct) out.stop = String(p.stopPct);
  if (p.auto) out.auto = '1';
  if (p.maxLev) out.lev = String(p.maxLev);
  return out;
}

export function planFromParams(params: Params): Partial<CopyPlan> & { id: string } {
  return {
    id: one(params.id) ?? '',
    agentId: one(params.agent) || null,
    amount: num(params.amount) ?? undefined,
    perTrade: num(params.perTrade),
    stopPct: num(params.stop),
    auto: one(params.auto) === '1',
    maxLev: num(params.lev),
  };
}

/** What the executor is sent as the subscription's limits. */
export function planLimits(p: Pick<CopyPlan, 'perTrade' | 'stopPct' | 'maxLev'>, perp: boolean): Limits {
  return {
    ...(p.perTrade ? { maxUsdcPerTrade: p.perTrade } : {}),
    ...(p.stopPct ? { stopLossPct: p.stopPct } : {}),
    ...(perp && p.maxLev ? { maxLeverage: p.maxLev } : {}),
  };
}

/** Max-per-trade choices, as shares of the amount, rounded to whole dollars. Null is no cap. */
export function perTradeChoices(amount: number): (number | null)[] {
  const out: (number | null)[] = [null];
  for (const share of [10, 25, 50]) {
    const v = Math.floor((amount * share) / 100);
    if (v >= 1 && !out.includes(v)) out.push(v);
  }
  return out;
}

export const STOP_CHOICES: readonly (number | null)[] = [null, 5, 10, 20, 30];
export const LEVERAGE_CAPS: readonly (number | null)[] = [null, 1, 2, 3, 5, 10];

/** The amount typed on the keypad, kept to a sane money string: one point, two decimals, no leading zeros. */
export function typeAmount(current: string, key: string): string {
  if (key === '⌫') return current.slice(0, -1);
  if (key === '.') return current.includes('.') ? current : `${current || '0'}.`;
  if (!/^\d$/.test(key)) return current;
  const [, dec] = current.split('.');
  if (dec !== undefined && dec.length >= 2) return current;
  if (current === '0') return key;
  const next = current + key;
  return Number(next) > 1_000_000 ? current : next;
}
