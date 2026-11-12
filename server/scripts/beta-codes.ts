/**
 * Mint closed-beta invite codes and write them to a CSV, outside the repository (2026-11-12).
 *
 *   cd server
 *   npx tsx scripts/beta-codes.ts --count 321 --label "launch 321" --out ~/Desktop/xorr-beta-launch-321.csv
 *
 * Against production, run it where the database URL is, as the other operator scripts do:
 *
 *   railway run -s executor -e production -- npx tsx scripts/beta-codes.ts --count 321 --label "launch 321"
 *
 * Options: --count N (1-2000, required), --label TEXT, --max-uses N (default 1: one person per code),
 * --expires YYYY-MM-DD or an ISO time, --out PATH (default ~/xorr-beta-codes-<label>-<time>.csv).
 *
 * The codes go only into the file, which is created with owner-only permissions and never overwritten. They are not
 * printed: a terminal's scrollback and a CI log are both places codes leak from. A path inside this repository is
 * refused, so a batch cannot be committed by accident. It mints with the same function `POST /ops/beta/codes` uses.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pool } from '../src/db/index.js';
import { displayCode, toCsv } from '../src/beta/codes.js';
import { OPERATOR, mintCodes } from '../src/beta/store.js';

function fail(message: string): never {
  console.error(`beta-codes: ${message}`);
  process.exit(1);
}

function args(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith('--')) fail(`unexpected argument "${a}"`);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) fail(`${a} needs a value`);
    out[a.slice(2)] = value;
    i++;
  }
  return out;
}

const opts = args(process.argv.slice(2));
const known = new Set(['count', 'label', 'max-uses', 'expires', 'out']);
for (const k of Object.keys(opts)) if (!known.has(k)) fail(`unknown option --${k}`);

const count = Number(opts.count);
if (!Number.isInteger(count) || count < 1 || count > 2000) fail('--count must be a whole number from 1 to 2000');
const label = (opts.label ?? '').trim();
if (label.length > 80) fail('--label must be 80 characters or fewer');
const maxUses = opts['max-uses'] === undefined ? 1 : Number(opts['max-uses']);
if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 100_000) fail('--max-uses must be a whole number from 1 to 100000');
const expiresAt = opts.expires ? new Date(opts.expires) : null;
if (expiresAt && Number.isNaN(expiresAt.getTime())) fail('--expires is not a date');
if (expiresAt && expiresAt.getTime() <= Date.now()) fail('--expires is in the past');

const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'codes';
const stamp = new Date().toISOString().replace(/[:.]/g, '').slice(0, 15);
const expand = (p: string) => (p === '~' || p.startsWith('~/') ? path.join(os.homedir(), p.slice(1)) : p);
const out = path.resolve(expand(opts.out ?? `~/xorr-beta-codes-${slug}-${stamp}.csv`));

const repo = path.resolve(import.meta.dirname, '..', '..');
if (out === repo || out.startsWith(repo + path.sep)) {
  fail(`refusing to write codes inside the repository (${repo}). Pass --out with a path outside it.`);
}
if (fs.existsSync(out)) fail(`${out} already exists. Codes are never written over an existing file.`);
if (!fs.existsSync(path.dirname(out))) fail(`the folder ${path.dirname(out)} does not exist`);

try {
  const codes = await mintCodes(pool, { count, label, maxUses, expiresAt, createdBy: OPERATOR });
  const csv = toCsv(
    ['code', 'label', 'max_uses', 'expires_at'],
    codes.map((c) => [displayCode(c), label, maxUses, expiresAt]),
  );
  fs.writeFileSync(out, csv, { flag: 'wx', mode: 0o600 });
  console.log(
    `Minted ${codes.length} code${codes.length === 1 ? '' : 's'}` +
      `${label ? ` labelled "${label}"` : ''}, ${maxUses} use${maxUses === 1 ? '' : 's'} each` +
      `${expiresAt ? `, expiring ${expiresAt.toISOString()}` : ''}.`,
  );
  console.log(`Written to ${out}`);
} catch (e) {
  fail(e instanceof Error ? e.message : String(e));
} finally {
  await pool.end();
}
