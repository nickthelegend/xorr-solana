/**
 * A prepared order lives in the memory of the copy that prepared it (`trade/orders.ts`, `venues/perps/message-orders.ts`),
 * and `POST /trade/send` must reach that same copy: on any other one the order is "unavailable" and the person is told
 * to quote and sign again. So wherever the production stack spreads requests over more than one API copy, it must keep
 * each caller on one copy. Round robin sent every other send to the wrong copy.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const caddyfile = fs.readFileSync(path.resolve(import.meta.dirname, '../../../infra/prod/Caddyfile'), 'utf8');

/** Every `reverse_proxy` block: its upstreams and its `lb_policy` line, comments dropped. */
function proxies(text: string): { upstreams: string[]; policy: string | null }[] {
  const lines = text.split('\n').map((l) => l.replace(/#.*$/, '').trim());
  const out: { upstreams: string[]; policy: string | null }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^reverse_proxy\s+(.*?)\s*\{?$/.exec(lines[i]!);
    if (!m) continue;
    let policy: string | null = null;
    for (let j = i + 1, depth = lines[i]!.endsWith('{') ? 1 : 0; j < lines.length && depth > 0; j++) {
      const l = lines[j]!;
      if (depth === 1 && l.startsWith('lb_policy')) policy = l.replace(/^lb_policy\s+/, '');
      depth += (l.match(/\{/g) ?? []).length - (l.match(/\}/g) ?? []).length;
    }
    out.push({ upstreams: m[1]!.split(/\s+/).filter(Boolean), policy });
  }
  return out;
}

describe('the production load balancer', () => {
  it('keeps each signed-in caller on one API copy, so the send reaches the copy that prepared the order', () => {
    const spread = proxies(caddyfile).filter((p) => p.upstreams.length > 1);
    expect(spread.length).toBeGreaterThan(0);
    for (const p of spread) expect(p.policy).toMatch(/^header\s+Authorization\b/i);
  });
});
