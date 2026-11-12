/**
 * What this process is for, and whether it is on its way out (2026-11-13).
 *
 * One image, three jobs. `all` is the single always-on instance the beta starts on: HTTP, the scheduler and the Mongo
 * mirror in one process, which is today's behaviour. Behind a load balancer the HTTP side scales by copies and the
 * scheduler must not, so `api` serves HTTP only and `worker` runs the scheduler (and answers its own health probes).
 * The scheduler is ALSO guarded by a Postgres advisory lock (`executor/leader.ts`), so two `all` or `worker` processes
 * by mistake still tick once.
 */
export type Role = 'all' | 'api' | 'worker';

const ROLES: readonly Role[] = ['all', 'api', 'worker'];

export function roleFromEnv(env: NodeJS.ProcessEnv = process.env): Role {
  const raw = (env.XORR_ROLE ?? '').trim().toLowerCase();
  if (raw === '') return 'all';
  if ((ROLES as readonly string[]).includes(raw)) return raw as Role;
  // A typo must not quietly become "all" and start a second scheduler next to the real one.
  throw new Error(`XORR_ROLE must be one of ${ROLES.join(', ')}, not "${env.XORR_ROLE}".`);
}

/** The full HTTP surface: every route in `app.ts`. A worker serves only `/livez` and `/readyz`. */
export const servesApi = (role: Role): boolean => role !== 'worker';

/** Whether this process competes for the scheduler lock. `SCHEDULER=off` still turns it off for `all` and `worker`. */
export const runsScheduler = (role: Role, env: NodeJS.ProcessEnv = process.env): boolean =>
  role !== 'api' && env.SCHEDULER !== 'off';

/*
 * Draining. Set the moment SIGTERM arrives, before the server stops accepting, so `/readyz` answers 503 and the load
 * balancer stops sending new requests while the ones in flight finish.
 */
let draining = false;

export function beginDrain(): void {
  draining = true;
}

export function isDraining(): boolean {
  return draining;
}

/** Where this process stands on the scheduler: not competing, waiting for the lock, or holding it. For the probes. */
export type SchedulerState = 'off' | 'standby' | 'leader';
let scheduler: SchedulerState = 'off';

export function setSchedulerState(s: SchedulerState): void {
  scheduler = s;
}

export function schedulerState(): SchedulerState {
  return scheduler;
}
