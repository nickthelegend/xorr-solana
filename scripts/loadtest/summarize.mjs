#!/usr/bin/env node
/**
 * Summarise the samples scripts/loadtest/run.sh took during a run (2026-11-19): per container, CPU and memory (mean,
 * p95, max) from `docker stats`, and Postgres connections (max total, max per application) from pg_stat_activity.
 *
 *   node scripts/loadtest/summarize.mjs "$TMPDIR/xorr-loadtest-…"
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
if (!dir) {
  console.error('usage: summarize.mjs <run directory>');
  process.exit(2);
}

const MB = { B: 1 / 1048576, KiB: 1 / 1024, MiB: 1, GiB: 1024, kB: 1 / 1024, MB: 1, GB: 1024 };
const toMiB = (s) => {
  const m = /([\d.]+)\s*([KMG]i?B|B|kB)/.exec(s);
  return m ? Number(m[1]) * (MB[m[2]] ?? 1) : NaN;
};
const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)] : NaN;
};
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const f = (n, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : '-');

const statsFile = path.join(dir, 'stats.tsv');
if (existsSync(statsFile)) {
  const by = new Map();
  for (const line of readFileSync(statsFile, 'utf8').split('\n')) {
    const [, name, cpu, mem] = line.split('\t');
    if (!name) continue;
    const row = by.get(name) ?? { cpu: [], mem: [], limit: '' };
    row.cpu.push(Number(String(cpu).replace('%', '')));
    const [used, limit] = String(mem).split('/');
    row.mem.push(toMiB(used));
    row.limit = (limit ?? '').trim();
    by.set(name, row);
  }
  console.log(`container samples (every ~5 s): ${[...by.values()][0]?.cpu.length ?? 0} per container`);
  console.log(`${'container'.padEnd(28)}${'cpu% mean'.padStart(11)}${'p95'.padStart(8)}${'max'.padStart(8)}${'MiB mean'.padStart(11)}${'max'.padStart(8)}  limit`);
  for (const [name, r] of [...by.entries()].sort()) {
    console.log(`${name.padEnd(28)}${f(mean(r.cpu)).padStart(11)}${f(pct(r.cpu, 95)).padStart(8)}${f(Math.max(...r.cpu)).padStart(8)}${f(mean(r.mem), 0).padStart(11)}${f(Math.max(...r.mem), 0).padStart(8)}  ${r.limit}`);
  }
}

const pgFile = path.join(dir, 'pg.tsv');
if (existsSync(pgFile)) {
  const perTs = new Map();
  const perApp = new Map();
  for (const line of readFileSync(pgFile, 'utf8').split('\n')) {
    const [ts, app, state, n] = line.split('\t');
    if (!ts || n === undefined) continue;
    perTs.set(ts, (perTs.get(ts) ?? 0) + Number(n));
    const key = `${app || '(none)'} ${state || '(no state)'}`;
    const k = `${ts}|${key}`;
    perApp.set(k, (perApp.get(k) ?? 0) + Number(n));
  }
  const maxByKey = new Map();
  for (const [k, n] of perApp) {
    const key = k.split('|')[1];
    maxByKey.set(key, Math.max(maxByKey.get(key) ?? 0, n));
  }
  const totals = [...perTs.values()];
  console.log(`\npostgres connections to db xorr (samples ${totals.length}): max ${Math.max(...totals)}, mean ${f(mean(totals))}`);
  for (const [k, n] of [...maxByKey.entries()].sort((a, b) => b[1] - a[1])) console.log(`  max ${String(n).padStart(3)}  ${k}`);
}
