import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { luckCheck, mcpRoutes, TOOLS } from './routes.js';

/** A stand-in for the app's own public routes: the MCP layer only forwards to them, so these answer what they would. */
function fakeApp() {
  const seen: { path: string; fwd: string | null }[] = [];
  const app = new Hono();
  app.get('/market/strategies/stats', (c) => {
    seen.push({ path: c.req.path, fwd: c.req.header('x-forwarded-for') ?? null });
    return c.json({ listed: 2, backtests: 40 });
  });
  app.get('/market/strategies', (c) => {
    seen.push({ path: `${c.req.path}?${new URL(c.req.url).searchParams}`, fwd: null });
    return c.json({ total: 0, listed: 2, strategies: [] });
  });
  app.get('/market/strategies/:id', (c) => c.json({ error: 'not_found' }, 404));
  const mcp = mcpRoutes((path, init) => Promise.resolve(app.request(path, init)), { webUrl: 'https://xorr.test/', allowedOrigins: ['https://ok.test'] });
  return { mcp, seen };
}

const rpc = (mcp: Hono, body: unknown, headers: Record<string, string> = {}) =>
  mcp.request('/mcp', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

describe('POST /mcp', () => {
  it('initializes with a protocol version it supports', async () => {
    const { mcp } = fakeApp();
    const res = await rpc(mcp, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } });
    const body = (await res.json()) as { result: { protocolVersion: string; capabilities: unknown; serverInfo: { name: string } } };
    expect(body.result.protocolVersion).toBe('2025-03-26');
    expect(body.result.serverInfo.name).toBe('xorr');
    const other = await rpc(mcp, { jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } });
    expect(((await other.json()) as { result: { protocolVersion: string } }).result.protocolVersion).toBe('2025-06-18');
  });

  it('answers a notification with 202 and no body', async () => {
    const { mcp } = fakeApp();
    const res = await rpc(mcp, { jsonrpc: '2.0', method: 'notifications/initialized' });
    expect(res.status).toBe(202);
  });

  it('lists only read-only tools, each with an object input schema', async () => {
    const { mcp } = fakeApp();
    const res = await rpc(mcp, { jsonrpc: '2.0', id: 3, method: 'tools/list' });
    const tools = ((await res.json()) as { result: { tools: { name: string; inputSchema: { type: string }; annotations: { readOnlyHint: boolean } }[] } }).result.tools;
    expect(tools.map((t) => t.name)).toEqual(TOOLS.map((t) => t.name));
    for (const t of tools) {
      expect(t.inputSchema.type).toBe('object');
      expect(t.annotations.readOnlyHint).toBe(true);
    }
  });

  it('calls a tool through the public route and forwards the caller address', async () => {
    const { mcp, seen } = fakeApp();
    const res = await rpc(mcp, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'market_stats', arguments: {} } }, { 'x-forwarded-for': '203.0.113.9' });
    const body = (await res.json()) as { result: { structuredContent: unknown; isError: boolean } };
    expect(body.result.isError).toBe(false);
    expect(body.result.structuredContent).toEqual({ listed: 2, backtests: 40 });
    expect(seen[0]).toEqual({ path: '/market/strategies/stats', fwd: '203.0.113.9' });
  });

  it('turns tool arguments into the listing query', async () => {
    const { mcp, seen } = fakeApp();
    await rpc(mcp, { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'list_strategies', arguments: { sort: 'sharpe', minTrades: 20, limit: 5 } } });
    expect(seen[0]!.path).toBe('/market/strategies?sort=sharpe&limit=5&minTrades=20');
  });

  it('reports bad arguments and missing listings as tool errors, not protocol errors', async () => {
    const { mcp } = fakeApp();
    const bad = await rpc(mcp, { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'list_strategies', arguments: { sort: 'vibes' } } });
    const b1 = (await bad.json()) as { result: { isError: boolean; content: { text: string }[] } };
    expect(b1.result.isError).toBe(true);
    expect(b1.result.content[0]!.text).toMatch(/Invalid arguments/);
    const missing = await rpc(mcp, { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'strategy_report', arguments: { id: 'nope' } } });
    const b2 = (await missing.json()) as { result: { isError: boolean; content: { text: string }[] } };
    expect(b2.result.isError).toBe(true);
    expect(b2.result.content[0]!.text).toMatch(/Not found/);
  });

  it('refuses unknown methods, bad JSON and browser origins it was not given', async () => {
    const { mcp } = fakeApp();
    const unknown = await rpc(mcp, { jsonrpc: '2.0', id: 8, method: 'resources/list' });
    expect(((await unknown.json()) as { error: { code: number } }).error.code).toBe(-32601);
    const parse = await mcp.request('/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' });
    expect(parse.status).toBe(400);
    const evil = await rpc(mcp, { jsonrpc: '2.0', id: 9, method: 'ping' }, { origin: 'https://evil.test' });
    expect(evil.status).toBe(403);
    const ok = await rpc(mcp, { jsonrpc: '2.0', id: 10, method: 'ping' }, { origin: 'https://ok.test' });
    expect(ok.status).toBe(200);
    expect((await mcp.request('/mcp')).status).toBe(405);
  });
});

describe('luckCheck', () => {
  it('passes a strong Sharpe measured once on a long sample', () => {
    const r = luckCheck({ sharpe: 2, periodsPerYear: 365, observations: 1500, trials: 1, skew: 0, kurtosis: 3 });
    expect(r.deflatedSharpe).toBeGreaterThan(0.95);
    expect(r.reading).toMatch(/Likely skill/);
  });

  it('calls the same Sharpe luck once thousands of variants with a wide spread were tried', () => {
    const r = luckCheck({ sharpe: 2, periodsPerYear: 365, observations: 1500, trials: 100_000, skew: 0, kurtosis: 3, trialSharpeStdev: 1 });
    expect(r.deflatedSharpe).toBeLessThan(0.5);
    expect(r.reading).toMatch(/Likely luck/);
    expect(r.luckBenchmarkSharpeAnnualised).toBeGreaterThan(2);
  });
});
