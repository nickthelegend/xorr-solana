/** All builders return simulated, unsigned mainnet transactions. App auth middleware guards this router. */
import { Hono } from 'hono';
import { z, ZodError } from 'zod';
import { venueOf, venues, compare, allMarkets } from '../venues/perps/index.js';
import * as phoenix from '../venues/perps/phoenix.js';
import * as velocity from '../venues/perps/velocity.js';
import { transports, venueIds } from '../venues/perps/index.js';
import { onboarding } from '../venues/perps/onboarding.js';
import { registerCosigned } from '../venues/perps/cosigned-orders.js';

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
    /^(unknown |invalid |no |specify |side |usd |leverage |slippageBps |account index |wallet |takeProfit |position public key|fees consume|order size|size exceeds|insufficient |Phoenix market is|Phoenix trader already|GMTrade market is|GMTrade reference price|specify position)/i.test(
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
      transport: transports[id as keyof typeof transports],
      tpsl: true,
      gated: id === 'phoenix',
      onboarding: `/perps/${id}/onboarding?owner=<public-key>`,
    })),
  }),
);
perpsRoutes.get('/perps/markets', async (c) => c.json(await allMarkets()));
perpsRoutes.get('/perps/quote', async (c) =>
  c.json(await compare(order.extend({ owner: owner.optional() }).parse(c.req.query()))),
);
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
/**
 * The venue's live order book, where it has one (2026-11-19, the web terminal): Phoenix runs a central limit order book;
 * the other venues price against pools or oracles and answer that they have no book, rather than an empty one.
 */
perpsRoutes.get('/perps/:venue/book', async (c) => {
  const venue = c.req.param('venue');
  const symbol = market.parse(c.req.query('market'));
  if (venue !== 'phoenix')
    return c.json({ venue, market: symbol, book: null, reason: 'This venue has no order book' });
  try {
    return c.json({ venue, market: symbol, book: await phoenix.orderBook(symbol) });
  } catch (e) {
    // A market Phoenix does not list has no book there; say so rather than fail the panel.
    if (e instanceof Error && /unknown Phoenix market/.test(e.message))
      return c.json({ venue, market: symbol, book: null, reason: 'Phoenix does not list this market' });
    throw e;
  }
});
perpsRoutes.get('/perps/:venue/positions', async (c) => {
  const wallet = owner.parse(c.req.query('owner')),
    options = account.parse(c.req.query());
  return c.json({
    positions: await venueOf(c.req.param('venue')).positions(wallet, options),
    cluster: 'mainnet-beta',
  });
});
// Phoenix keeps its detailed state fields (read by the app) and adds the structured steps.
perpsRoutes.get('/perps/phoenix/onboarding', async (c) => {
  const wallet = owner.parse(c.req.query('owner')),
    options = account.parse(c.req.query());
  const [state, steps] = await Promise.all([
    phoenix.onboarding(wallet, options),
    onboarding('phoenix', wallet, options),
  ]);
  return c.json({ ...state, ...steps, state: state.state, canOpen: steps.canOpen });
});
perpsRoutes.get('/perps/:venue/onboarding', async (c) => {
  const venue = z.enum(venueIds).parse(c.req.param('venue'));
  const usd = z.coerce.number().finite().positive().max(1e9).optional().parse(c.req.query('usd'));
  return c.json(
    await onboarding(venue, owner.parse(c.req.query('owner')), {
      ...account.parse(c.req.query()),
      ...(usd ? { usd } : {}),
    }),
  );
});
perpsRoutes.post('/perps/phoenix/onboarding/register', async (c) => {
  const body = z
    .object({ owner })
    .strict()
    .parse(await c.req.json());
  return c.json(await registerCosigned(await phoenix.buildRegister(body.owner)));
});
perpsRoutes.post('/perps/phoenix/onboarding/deposit', async (c) =>
  c.json(
    await phoenix.buildDeposit(
      z
        .object({ owner, usdc: z.number().finite().positive().max(1e7), ...account.shape })
        .strict()
        .parse(await c.req.json()),
    ),
  ),
);
perpsRoutes.post('/perps/velocity/onboarding/deposit', async (c) =>
  c.json(
    await velocity.buildOnboardDeposit(
      z
        .object({ owner, usdt: z.number().finite().positive().max(1e7), ...account.shape })
        .strict()
        .parse(await c.req.json()),
    ),
  ),
);
/** Venue co-signed builds are stored for review so `/trade/cosigned/send` can submit them once. */
async function reviewed<T extends object>(result: T) {
  return 'signing' in result && result.signing === 'cosigned'
    ? registerCosigned(result as unknown as Parameters<typeof registerCosigned>[0])
    : result;
}
perpsRoutes.post('/perps/:venue/open', async (c) => {
  const venue = c.req.param('venue'),
    input = open.parse(await c.req.json());
  try {
    return c.json(await reviewed(await venueOf(venue).buildOpen(input)));
  } catch (e) {
    // Not set up on this venue: answer with the structured steps instead of a dead end.
    const state = (venueIds as readonly string[]).includes(venue)
      ? await onboarding(venue, input.owner, { ...input }).catch(() => null)
      : null;
    if (state && !state.canOpen)
      return c.json({ status: 'blocked', error: 'Venue onboarding required', ...state }, 409);
    throw e;
  }
});
perpsRoutes.post('/perps/:venue/close', async (c) =>
  c.json(
    await reviewed(await venueOf(c.req.param('venue')).buildClose(close.parse(await c.req.json()))),
  ),
);
perpsRoutes.post('/perps/:venue/tpsl', async (c) =>
  c.json(
    await reviewed(await venueOf(c.req.param('venue')).buildTpsl(tpsl.parse(await c.req.json()))),
  ),
);
