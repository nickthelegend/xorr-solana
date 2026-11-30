import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { test } from 'node:test';
import { promisify } from 'node:util';
import pg from 'pg';

const run = promisify(execFile);
const server = new URL('../', import.meta.url);

test('local Solana selects the v2 database and explicit URLs take precedence', async () => {
  // A fresh process observes the same import-time settings as the executor and migrator.
  const databasePath = async (env) => {
    const { stdout } = await run(process.execPath, [
      '--import', 'tsx', '--input-type=module', '--eval',
      "import { DATABASE_URL } from './src/db/index.ts'; console.log(new URL(DATABASE_URL).pathname);",
    ], {
      cwd: server,
      env: { PATH: process.env.PATH, DOTENV_CONFIG_PATH: '/dev/null', ...env },
    });
    return stdout.trim();
  };
  assert.equal(await databasePath({ XORR_CHAIN: 'solana-localnet' }), '/xorr_v2_local');
  assert.equal(await databasePath({ XORR_CHAIN: 'solana-fork' }), '/xorr_v2_local');
  assert.equal(await databasePath({ XORR_CHAIN: 'localnet' }), '/xorr');
  const explicit = { XORR_CHAIN: 'solana-localnet', DATABASE_URL: 'postgres://localhost/selected' };
  assert.equal(await databasePath(explicit), '/selected');
  assert.equal(await databasePath({ ...explicit, DATABASE_URL_UNPOOLED: 'postgres://localhost/direct' }), '/direct');
});

test('the executor migrates an empty PostgreSQL database and can run again', async () => {
  const url = new URL(process.env.TEST_POSTGRES_URL ?? 'postgres://localhost/postgres');
  const admin = new pg.Client({ connectionString: url.href });
  const name = 'xorr_migrations_' + randomUUID().replaceAll('-', '');
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${name}" TEMPLATE template0`);
    try {
      url.pathname = '/' + name;
      const db = new pg.Client({ connectionString: url.href });
      await db.connect();
      try {
        const migrate = () => run(process.execPath, ['--import', 'tsx', 'src/db/migrate.ts'], {
          cwd: server,
          env: { ...process.env, DOTENV_CONFIG_PATH: '/dev/null', XORR_CHAIN: 'solana-localnet',
            DATABASE_URL: url.href, DATABASE_URL_UNPOOLED: url.href },
        });
        const history = async () => (await db.query(
          'SELECT name, applied_at::text FROM schema_migrations ORDER BY name COLLATE "C"',
        )).rows;
        const starts = await Promise.allSettled([migrate(), migrate()]);
        for (const start of starts) {
          if (start.status === 'rejected') throw start.reason;
        }
        const applied = await history();
        const files = await readdir(new URL('src/db/migrations/', server));
        assert.deepEqual(applied.map(row => row.name), files.filter(name => name.endsWith('.sql')).sort());
        await db.query('SELECT s.chain, r.chain, p.chain FROM strategies s, strategy_runs r, positions p LIMIT 0');
        await db.query('SELECT symbol, at, usd, source FROM price_observations LIMIT 0');
        await migrate();
        assert.deepEqual(await history(), applied);
      } finally {
        await db.end();
      }
    } finally {
      await admin.query(`DROP DATABASE "${name}"`);
    }
  } finally {
    await admin.end();
  }
});
