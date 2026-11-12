import { Hono } from 'hono';
import { z, ZodError } from 'zod';
import { jupiter, pmamm, venueOf } from '../venues/predict/index.js';
import { gate, notices, verifiedCountry } from '../venues/predict/compliance.js';
import { PredictionError, categories } from '../venues/predict/shared.js';
import * as xorr from '../venues/predict/xorr.js';
import { venueOf as perpsVenue, venueIds as perpsVenueIds } from '../venues/perps/index.js';

export const predictRoutes = new Hono();
const id = z.string().trim().min(1).max(150);
const owner = z.string().trim().min(32).max(44);
const amount = z.string().regex(/^\d{1,12}(?:\.\d{1,6})?$/);
const discovery = z
  .object({
    provider: z.enum(jupiter.providers).optional(),
    category: z.enum(['all', ...categories]).optional(),
    start: z.coerce.number().int().min(0).max(10000).default(0),
    end: z.coerce.number().int().min(1).max(10100).default(10),
    query: z.string().trim().min(1).max(200).optional(),
    filter: z.enum(['live', 'trending', 'new', 'upcoming']).optional(),
    event: id.optional(),
    creator: owner.optional(),
    includeClosed: z.enum(['true', 'false']).optional(),
  })
  .refine((v) => v.end > v.start && v.end - v.start <= 100, 'Page must contain 1–100 events');
const trade = z
  .object({
    market: id,
    side: z.enum(['yes', 'no']),
    amount,
    owner: owner.optional(),
    position: owner.optional(),
    slippageBps: z.coerce.number().int().min(0).max(1000).optional(),
  })
  .strict();
const claim = z.object({ owner, market: id.optional(), position: owner.optional() }).strict();
predictRoutes.onError((error, c) => {
  if (error instanceof ZodError || error instanceof SyntaxError)
    return c.json({ status: 'failed', error: 'Invalid prediction request' }, 400);
  if (error instanceof PredictionError)
    return c.json({ status: 'blocked', error: error.message }, error.status);
  if (error.message.startsWith('Setup required:'))
    return c.json({ status: 'blocked', error: error.message }, 409);
  return c.json(
    { status: 'blocked', error: 'Live prediction API/RPC or unsigned simulation unavailable' },
    502,
  );
});
predictRoutes.get('/predict/venues', (c) =>
  c.json({
    chain: 'solana',
    cluster: 'mainnet-beta',
    core: 'pmamm',
    venues: Object.entries(notices).map(([id, compliance]) => ({
      id,
      signing: 'external',
      compliance,
    })),
  }),
);
predictRoutes.get('/predict/categories', (c) =>
  c.json({ categories, pmamm: 'On-chain markets have no category field' }),
);
// Static XORR routes precede the generic venue middleware: "stats" is never a venue.
const cluster = z.enum(['devnet', 'mainnet-beta']).default('devnet');
predictRoutes.get('/predict/ours', async (c) =>
  c.json(
    await xorr.xorrMarkets(
      cluster.parse(c.req.query('cluster')),
      c.req.query('includeClosed') === 'true',
    ),
  ),
);
predictRoutes.get('/predict/stats', async (c) =>
  c.json(await xorr.stats(cluster.parse(c.req.query('cluster')))),
);
predictRoutes.get('/predict/resolutions', async (c) =>
  c.json(await xorr.resolutions(cluster.parse(c.req.query('cluster')))),
);
predictRoutes.get('/predict/resolutions/:market', async (c) => {
  const market = owner.parse(c.req.param('market'));
  const result = await xorr.resolutions(cluster.parse(c.req.query('cluster')), market);
  return c.json(result, result.data.length ? 200 : 404);
});
predictRoutes.get('/predict/hedge', async (c) => {
  const input = z
    .object({
      venue: z.enum(perpsVenueIds),
      market: id,
      position: owner.optional(),
      traderPdaIndex: z.coerce.number().int().min(0).max(255).optional(),
      subaccountIndex: z.coerce.number().int().min(0).max(255).optional(),
    })
    .strict()
    .parse(c.req.query());
  // Public-chain reads do not initialize wallet/Privy/DB dependencies.
  // The deployed app still applies its existing auth middleware to this router.
  const { requireWallet } = await import('./wallet-context.js');
  const wallet = await requireWallet(c);
  if (!['solana-mainnet', 'mainnet-beta'].includes(wallet.cluster))
    throw new PredictionError('Connect a Solana mainnet wallet');
  const adapter = perpsVenue(input.venue);
  const positions = await adapter.positions(wallet.address, {
    traderPdaIndex: input.traderPdaIndex,
    subaccountIndex: input.subaccountIndex,
  });
  const rows = positions.filter(
    (p) =>
      p.market === input.market &&
      (input.subaccountIndex == null ||
        ('subaccountIndex' in p && p.subaccountIndex === input.subaccountIndex)) &&
      (!input.position ||
        ('positionPubkey' in p && p.positionPubkey === input.position) ||
        ('position' in p && p.position === input.position)),
  );
  if (rows.length !== 1) throw new PredictionError('Select one currently open perp position', 409);
  const position = rows[0]!;
  if (
    !('entryPrice' in position) ||
    position.entryPrice == null ||
    !(position.entryPrice > 0) ||
    !['long', 'short'].includes(position.side)
  )
    throw new PredictionError('Position entry price is unavailable', 409);
  return c.json(
    await xorr.hedge({
      market: position.market,
      side: position.side as 'long' | 'short',
      entryPrice: position.entryPrice,
    }),
  );
});
predictRoutes.get('/predict/:venue/compliance', (c) => {
  const venue = venueOf(c.req.param('venue')),
    country = verifiedCountry(c.req.raw.headers);
  let allowed = venue !== 'jupiter' || c.req.header('x-xorr-prediction-eligibility') === 'accepted';
  try {
    gate(venue, country);
  } catch {
    allowed = false;
  }
  return c.json({ venue, country: country ?? null, allowed, ...notices[venue] });
});
predictRoutes.use('/predict/:venue/*', async (c, next) => {
  const venue = venueOf(c.req.param('venue')!);
  gate(venue, verifiedCountry(c.req.raw.headers));
  if (venue === 'jupiter' && c.req.header('x-xorr-prediction-eligibility') !== 'accepted')
    throw new PredictionError(
      'Jupiter terms eligibility representation required; see /predict/jupiter/compliance',
      403,
    );
  await next();
});
predictRoutes.get('/predict/:venue/categories', (c) =>
  c.json({
    categories: venueOf(c.req.param('venue')) === 'jupiter' ? categories : [],
    source: notices[venueOf(c.req.param('venue'))].source,
  }),
);
predictRoutes.get('/predict/:venue/events', async (c) => {
  const v = venueOf(c.req.param('venue')),
    input = discovery.parse(c.req.query());
  return c.json(
    v === 'jupiter'
      ? await jupiter.events(input, verifiedCountry(c.req.raw.headers))
      : {
          data: await pmamm.events({
            creator: input.creator,
            includeClosed: input.includeClosed === 'true',
          }),
        },
  );
});
predictRoutes.get('/predict/:venue/events/:event', async (c) => {
  const v = venueOf(c.req.param('venue')),
    event = id.parse(c.req.param('event'));
  return c.json(
    v === 'jupiter'
      ? await jupiter.event(event, verifiedCountry(c.req.raw.headers))
      : await pmamm.event(event),
  );
});
predictRoutes.get('/predict/:venue/markets', async (c) => {
  const v = venueOf(c.req.param('venue')),
    input = discovery.parse(c.req.query());
  return c.json({
    markets:
      v === 'jupiter'
        ? await jupiter.markets(input, verifiedCountry(c.req.raw.headers))
        : input.event
          ? (await pmamm.event(input.event)).markets
          : await pmamm.markets({
              creator: input.creator,
              includeClosed: input.includeClosed === 'true',
            }),
  });
});
predictRoutes.get('/predict/:venue/markets/:market', async (c) => {
  const v = venueOf(c.req.param('venue')),
    market = id.parse(c.req.param('market'));
  return c.json(
    v === 'jupiter'
      ? await jupiter.market(market, verifiedCountry(c.req.raw.headers))
      : await pmamm.market(market),
  );
});
predictRoutes.get('/predict/:venue/prices', async (c) => {
  const v = venueOf(c.req.param('venue')),
    market = id.parse(c.req.query('market'));
  return c.json(
    v === 'jupiter'
      ? await jupiter.prices(market, verifiedCountry(c.req.raw.headers))
      : await pmamm.prices(market),
  );
});
predictRoutes.get('/predict/:venue/quote', async (c) => {
  const v = venueOf(c.req.param('venue'));
  const { action, ...rest } = c.req.query();
  const input = {
    ...trade.parse(rest),
    action: z.enum(['buy', 'sell']).default('buy').parse(action),
  };
  return c.json(
    v === 'jupiter'
      ? await jupiter.quote(input, verifiedCountry(c.req.raw.headers))
      : await pmamm.quote(input),
  );
});
for (const action of ['buy', 'sell'] as const)
  predictRoutes.post(`/predict/:venue/${action}`, async (c) => {
    const v = venueOf(c.req.param('venue')!),
      input = { ...trade.extend({ owner }).parse(await c.req.json()), action };
    return c.json(
      v === 'jupiter'
        ? await jupiter.buildTrade(input, verifiedCountry(c.req.raw.headers))
        : await pmamm.buildTrade(input),
    );
  });
predictRoutes.get('/predict/:venue/positions', async (c) => {
  const v = venueOf(c.req.param('venue')),
    wallet = owner.parse(c.req.query('owner'));
  return c.json(
    v === 'jupiter'
      ? await jupiter.positions(
          wallet,
          verifiedCountry(c.req.raw.headers),
          z
            .object({
              start: z.coerce.number().int().min(0).default(0),
              end: z.coerce.number().int().min(1).default(100),
            })
            .parse(c.req.query()),
        )
      : { data: await pmamm.positions(wallet) },
  );
});
predictRoutes.post('/predict/:venue/claim', async (c) => {
  const v = venueOf(c.req.param('venue')),
    input = claim.parse(await c.req.json());
  if (v === 'jupiter')
    return c.json(
      await jupiter.buildClaim(
        { owner: input.owner, position: owner.parse(input.position) },
        verifiedCountry(c.req.raw.headers),
      ),
    );
  return c.json(await pmamm.buildClaim({ owner: input.owner, market: id.parse(input.market) }));
});
