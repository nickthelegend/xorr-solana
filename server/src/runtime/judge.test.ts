import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { rpcRelay } from '../routes/rpcRelay.js';
import { judgeGuard, signingUnavailable } from './judge.js';

describe('read-only judge server', () => {
  const app = new Hono();
  app.use('*', judgeGuard);
  app.route('/', rpcRelay);
  app.all('*', c => c.text('available'));
  afterEach(() => vi.unstubAllEnvs());

  it('permits reads and rejects signing, trading and ticks before dispatch', async () => {
    vi.stubEnv('XORR_JUDGE_MODE', '1');
    expect((await app.request('/perps/venues')).status).toBe(200);
    for (const path of ['/ops/tick', '/trade/prepare', '/trade/send', '/trade/cosigned/send', '/perps/phoenix/open', '/delegation/record']) {
      const res = await app.request(path, { method: 'POST' });
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: signingUnavailable });
    }
  });

  it('refuses a broadcast anywhere in a JSON-RPC batch', async () => {
    vi.stubEnv('XORR_JUDGE_MODE', '1');
    for (const body of [{ method: 'sendTransaction' }, [{ method: 'getSlot' }, { method: 'sendTransaction' }]]) {
      const res = await app.request('/rpc', { method: 'POST', body: JSON.stringify(body) });
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: signingUnavailable });
    }
  });
});
