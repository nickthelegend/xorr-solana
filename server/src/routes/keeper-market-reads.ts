import { Hono } from 'hono';
import { requireWallet } from './wallet-context.js';
import * as pmamm from '../venues/predict/pmamm.js';

export const keeperMarketReads = new Hono();
keeperMarketReads.get('/predict/ours/market/:market', async c =>
  c.json(await pmamm.market(c.req.param('market'), 'devnet')),
);
keeperMarketReads.get('/predict/ours/positions', async c =>
  c.json({ data: await pmamm.positions((await requireWallet(c)).address, 'devnet') }),
);
