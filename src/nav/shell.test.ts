import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { activeTab, SHELL_TABS } from './shell';
import { TOOLS, resolveToolRoute, routeParameters, toolHref } from './tools';
import { todayChange } from './home';

const APP = path.resolve(import.meta.dirname, '../../app');
function routes(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const file = path.join(dir, e.name);
    if (e.isDirectory()) return routes(file);
    if (!e.name.endsWith('.tsx') || ['_layout.tsx', '+not-found.tsx'].includes(e.name)) return [];
    const parts = path
      .relative(APP, file)
      .replace(/\.tsx$/, '')
      .split('/')
      .filter((p) => !p.startsWith('('));
    if (parts.at(-1) === 'index') parts.pop();
    return ['/' + parts.join('/')];
  });
}
describe('v2 navigation preserves routes', () => {
  it('has exactly four destinations and Pad belongs to You', () => {
    expect(SHELL_TABS).toEqual(['home', 'trade', 'agent', 'you']);
    expect(['/', '/trade', '/agent', '/you', '/pad', '/bot'].map(activeTab)).toEqual([
      'home',
      'trade',
      'agent',
      'you',
      'you',
      'agent',
    ]);
    expect(activeTab('/unrecognized')).toBeNull();
  });
  it('indexes every existing screen exactly once, including dynamic and guarded routes', () => {
    expect(TOOLS.map((t) => t.route).sort()).toEqual(routes(APP).sort());
    expect(new Set(TOOLS.map((t) => t.route)).size).toBe(TOOLS.length);
  });
  it('keeps static URLs and requests real identifiers for dynamic URLs', () => {
    expect(toolHref('/pad')).toBe('/pad');
    expect(toolHref('/asset/[symbol]')).toBe('/tool?route=%2Fasset%2F%5Bsymbol%5D');
    expect(routeParameters('/bot/[id]/settings')).toEqual(['id']);
    expect(resolveToolRoute('/asset/[symbol]', {})).toBeNull();
    expect(resolveToolRoute('/asset/[symbol]', { symbol: 'BAD?side=buy' })).toBeNull();
    expect(resolveToolRoute('/unknown/[id]', { id: '1' })).toBeNull();
    expect(resolveToolRoute('/asset/[symbol]', { symbol: 'SOL' })).toBe('/asset/SOL');
  });
});
describe('today’s balance change', () => {
  const now = new Date(2026, 10, 12, 14);
  const point = (hour: number, value: number) => ({
    at: new Date(2026, 10, 12, hour).getTime(),
    totalUsd: value,
  });
  it('uses ordered real observations from today only', () => {
    expect(todayChange([point(12, 22), point(-1, 2), point(1, 20), point(15, 200)], now)).toBe(2);
  });
  it('distinguishes missing observations from a measured zero', () => {
    expect(todayChange(undefined, now)).toBeNull();
    expect(todayChange([point(1, 20)], now)).toBeNull();
    expect(todayChange([point(1, 20), point(12, 20)], now)).toBe(0);
  });
});
