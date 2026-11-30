import pg from 'pg';
import 'dotenv/config';
import { CHAIN_KEY as EVM_CHAIN_KEY } from '../evm/chains.js';
import { ON_SOLANA, activeClusterKey } from '../solana/clusters.js';

/** The chain every row is scoped to: the Solana cluster on a Solana executor (2026-09-19), the EVM chain otherwise. */
const CHAIN_KEY = ON_SOLANA ? activeClusterKey() : EVM_CHAIN_KEY;

const { Pool } = pg;

/*
 * Neon's direct URL first, when the Neon integration provides one (2026-10-25). Its `DATABASE_URL` is the pooled
 * endpoint, and the pooler refuses the startup option below ("unsupported startup parameter in options").
 */
// Local Solana development has its own v2 schema. The legacy xorr database can contain
// pre-Privy wallets with no user_id, so its strategy rows cannot be attributed to v2 users.
const localDatabase = ON_SOLANA && ['solana-fork', 'solana-localnet'].includes(CHAIN_KEY) ? 'xorr_v2_local' : 'xorr';
export const DATABASE_URL =
  process.env.DATABASE_URL_UNPOOLED ??
  process.env.DATABASE_URL ??
  `postgres://${process.env.USER ?? 'postgres'}@localhost:5432/${localDatabase}`;

/*
 * Every connection says which chain it serves (PLAN.md 2.6).
 *
 * `positions`, `strategies` and `strategy_runs` carry a `chain` column that defaults to this session
 * setting, and their wallet-wide and global reads filter on it (`THIS_CHAIN`). Set in each
 * connection's startup packet, so nothing has to remember to pass it — the scripts that share this
 * pool included — and a row cannot be written without its chain or read across one.
 */
if (!/^[a-z0-9-]+$/.test(CHAIN_KEY)) {
  throw new Error(`XORR_CHAIN must be a plain chain key such as base-sepolia, not "${CHAIN_KEY}".`);
}

/**
 * A whole number from the environment, or the default; anything else stops the process with the variable's name.
 *
 * A typo'd pool size silently became `NaN` and pg treated it as "no limit" — exactly the failure a production knob must
 * not have. Exported for the leader lock and the readiness probe, which read the same settings.
 */
export function intFromEnv(name: string, fallback: number, env: NodeJS.ProcessEnv = process.env): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a whole number of 0 or more, not "${raw}".`);
  return n;
}

/*
 * Pool settings, per process (2026-11-13). Every instance opens up to `PG_POOL_MAX` connections, so the database sees
 * `replicas × PG_POOL_MAX` (+1 for the scheduler's leader lock on the worker). docs/INFRA.md has the arithmetic for the
 * free tiers.
 */
export const PG_POOL_MAX = intFromEnv('PG_POOL_MAX', 10);
/**
 * The longest any one statement may run before Postgres cancels it. A query stuck behind a lock or a runaway scan held a
 * pool slot forever, and ten of those is an executor that answers nothing. 0 turns it off (migrations do, see migrate.ts).
 */
export const PG_STATEMENT_TIMEOUT_MS = intFromEnv('PG_STATEMENT_TIMEOUT_MS', 15_000);
/** How long a request waits for a free connection (or a new one) before it fails loudly instead of queueing forever. */
export const PG_CONNECT_TIMEOUT_MS = intFromEnv('PG_CONNECT_TIMEOUT_MS', 10_000);
/** Idle connections are closed after this, so a quiet instance gives its slots back to the others. */
export const PG_IDLE_TIMEOUT_MS = intFromEnv('PG_IDLE_TIMEOUT_MS', 30_000);

/** The startup options every connection sends: the chain (above) and the statement timeout. */
export function startupOptions(statementTimeoutMs: number = PG_STATEMENT_TIMEOUT_MS): string {
  return `-c xorr.chain_key=${CHAIN_KEY} -c statement_timeout=${statementTimeoutMs}`;
}

export const pool = new Pool({
  connectionString: DATABASE_URL,
  max: PG_POOL_MAX,
  options: startupOptions(),
  connectionTimeoutMillis: PG_CONNECT_TIMEOUT_MS,
  idleTimeoutMillis: PG_IDLE_TIMEOUT_MS,
  // TCP keepalive, so a connection a NAT or a managed proxy silently dropped is noticed instead of hanging a query.
  keepAlive: true,
});

/*
 * An idle client's error is the pool's to report, not the process's to die of.
 *
 * Without a listener, a connection the database closed while it sat idle in the pool (a restart, a failover, Neon
 * suspending a compute) is an unhandled 'error' event, and Node exits. The pool already discards that client; the next
 * query opens a fresh one.
 */
pool.on('error', (e) => {
  console.error(`[db] idle client error (discarded, the pool reconnects): ${e.message}`);
});

export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const res = await pool.query<T>(text, params);
  return res.rows;
}

export async function one<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  const rows = await query<T>(text, params);
  return rows[0];
}

/** Run a set of statements in a single transaction. Used by every money-moving path. */
export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
