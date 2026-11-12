/** All builders return simulated, unsigned mainnet transactions. App auth middleware guards this router. */
import { Hono } from 'hono';
import { z, ZodError } from 'zod';
import { venueOf, venues, compare, allMarkets } from '../venues/perps/index.js';
import * as phoenix from '../venues/perps/phoenix.js';

export const perpsRoutes = new Hono();
const market = z.string().trim().min(1).max(100);
const owner = z.string().trim().min(32).max(44);
const account = z.object({
  traderPdaIndex: z.coerce.number().int().min(0).max(255).optional(),
  subaccountIndex: z.coerce.number().int().min(0).max(255).optional(),
});
const order = z.object({
  market,
  side: z.enum(['long', 'short']),
  usd: z.coerce.number().finite().positive().max(1e9),
  leverage: z.coerce.number().finite().min(1).max(1000),
});
const open = order
  .extend({ owner, slippageBps: z.number().int().min(0).max(1000).optional(), ...account.shape })
  .strict();
const close = z
  .object({
    owner,
    market,
    position: owner.optional(),
    slippageBps: z.number().int().min(0).max(1000).optional(),
    ...account.shape,
  })
  .strict();
const tpsl = close
  .extend({
    takeProfit: z.number().finite().positive().optional(),
    stopLoss: z.number().finite().positive().optional(),
  })
  .refine((v) => v.takeProfit != null || v.stopLoss != null, {
    message: 'takeProfit or stopLoss is required',
  });

perpsRoutes.onError((error, c) => {
  if (error instanceof ZodError)
    return c.json({ status: 'failed', error: 'Invalid perps request', issues: error.issues }, 400);
  if (error instanceof SyntaxError)
    return c.json({ status: 'failed', error: 'Invalid JSON body' }, 400);
  const message = error.message;
  if (message.startsWith('Jupiter TP/SL requires'))
    return c.json({ status: 'blocked', reason: 'keeper_signature_required', error: message }, 409);
  if (message.startsWith('Setup required:'))
    return c.json({ status: 'blocked', error: message }, 409);
  if (
    /^(unknown |invalid |no |specify |side |usd |leverage |slippageBps |account index |wallet |takeProfit |position public key|fees consume|order size|size exceeds|insufficient |Phoenix market is)/i.test(
      message,
    )
  ) {
    return c.json({ status: 'blocked', error: message }, 400);
  }
  // RPC errors can embed credential-bearing URLs. Never return arbitrary upstream error text.
  return c.json(
    { status: 'blocked', error: 'Live perps API/RPC or unsigned simulation unavailable' },
    502,
  );
});

perpsRoutes.get('/perps/venues', (c) =>
  c.json({
    chain: 'solana',
    cluster: 'mainnet-beta',
    venues: Object.entries(venues).map(([id, v]) => ({
      id,
      label: v.label,
      signing: 'signing' in v ? v.signing : 'external',
      tpsl: true,
      gated: id === 'phoenix',
    })),
  }),
);
perpsRoutes.get('/perps/markets', async (c) => c.json(await allMarkets()));
perpsRoutes.get('/perps/quote', async (c) => c.json(await compare(order.parse(c.req.query()))));
perpsRoutes.get('/perps/:venue/markets', async (c) =>
  c.json({
    venue: c.req.param('venue'),
    markets: await venueOf(c.req.param('venue')).perpMarkets(),
    cluster: 'mainnet-beta',
  }),
);
perpsRoutes.get('/perps/:venue/mark', async (c) => {
  const symbol = market.parse(c.req.query('market'));
  return c.json({
    market: symbol,
    markPrice: await venueOf(c.req.param('venue')).price(symbol),
    cluster: 'mainnet-beta',
  });
});
perpsRoutes.get('/perps/:venue/funding', async (c) =>
  c.json(await venueOf(c.req.param('venue')).funding(market.parse(c.req.query('market')))),
);
perpsRoutes.get('/perps/:venue/quote', async (c) =>
  c.json(await venueOf(c.req.param('venue')).perpQuote(order.parse(c.req.query()))),
);
perpsRoutes.get('/perps/:venue/positions', async (c) => {
  const wallet = owner.parse(c.req.query('owner')),
    options = account.parse(c.req.query());
  return c.json({
    positions: await venueOf(c.req.param('venue')).positions(wallet, options),
    cluster: 'mainnet-beta',
  });
});
perpsRoutes.get('/perps/phoenix/onboarding', async (c) =>
  c.json(await phoenix.onboarding(owner.parse(c.req.query('owner')), account.parse(c.req.query()))),
);
perpsRoutes.post('/perps/:venue/open', async (c) =>
  c.json(await venueOf(c.req.param('venue')).buildOpen(open.parse(await c.req.json()))),
);
perpsRoutes.post('/perps/:venue/close', async (c) =>
  c.json(await venueOf(c.req.param('venue')).buildClose(close.parse(await c.req.json()))),
);
perpsRoutes.post('/perps/:venue/tpsl', async (c) =>
  c.json(await venueOf(c.req.param('venue')).buildTpsl(tpsl.parse(await c.req.json()))),
);
