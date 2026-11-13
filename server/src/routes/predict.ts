import { Hono } from 'hono';
import { z, ZodError } from 'zod';
import { jupiter, pmamm, triad, venueOf, world } from '../venues/predict/index.js';
import { gate, notices, verifiedCountry } from '../venues/predict/compliance.js';
import { PredictionError, categories } from '../venues/predict/shared.js';
import * as xorr from '../venues/predict/xorr.js';
import { venueOf as perpsVenue, venueIds as perpsVenueIds } from '../venues/perps/index.js';

export const predictRoutes = new Hono();
/** What each venue's routes can do; a false entry answers 409 with the documented blocker. */
const capabilities = {
  jupiter: { markets: true, prices: true, positions: true, trade: true, claim: true },
  pmamm: { markets: true, prices: true, positions: true, trade: true, claim: true },
  triad: { markets: true, prices: true, positions: true, trade: true, claim: true },
  world: {
    markets: true,
    prices: false,
    positions: true,
    trade: false,
    claim: false,
    blockers: world.blocked,
  },
} as const;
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
      venue: id,
      signing: 'external',
      capabilities: capabilities[id as keyof typeof capabilities],
      compliance,
    })),
  }),
);
predictRoutes.get('/predict/categories', (c) =>
  c.json({ categories, pmamm: 'On-chain markets have no category field' }),
);
/**
 * One listing across venues, each row tagged with `venue`, prices in cents (null when the
 * venue publishes none). A venue that fails or is gated is reported in `venues`, never hidden.
 * Jupiter joins only with a verified region and the terms representation (see compliance).
 */
predictRoutes.get('/predict/markets', async (c) => {
  const limit = z.coerce.number().int().min(1).max(100).default(20).parse(c.req.query('limit'));
  const country = verifiedCountry(c.req.raw.headers);
  type Row = {
    venue: string;
    market: string;
    title: string | null;
    yesCents: number | null;
    noCents: number | null;
    tradable: boolean;
    endTs: number | null;
  };
  const loaders: Record<string, () => Promise<Row[]>> = {
    pmamm: async () =>
      (await pmamm.markets()).map((m) => ({
        venue: 'pmamm',
        market: m.market,
        title: m.name,
        yesCents: m.yesCents,
        noCents: m.noCents,
        tradable: m.tradable,
        endTs: m.endTs,
      })),
    triad: async () =>
      (await triad.markets()).map((m) => ({
        venue: 'triad',
        market: m.market,
        title: m.question,
        yesCents: m.yesCents,
        noCents: m.noCents,
        tradable: m.tradable,
        endTs: m.endTs,
      })),
    world: async () =>
      (await world.markets({ start: 0, end: limit })).data.map((m) => ({
        venue: 'world',
        market: m.market,
        title: m.title,
        yesCents: null,
        noCents: null,
        tradable: false,
        endTs: null,
      })),
    jupiter: async () => {
      gate('jupiter', country);
      if (c.req.header('x-xorr-prediction-eligibility') !== 'accepted')
        throw new PredictionError('Jupiter terms eligibility representation required', 403);
      return (await jupiter.markets({ start: 0, end: 10 }, country)).map((m) => {
        const row = m as typeof m & { title?: string; metadata?: { title?: string } };
        const cents = (n: number | null | undefined) => (n == null ? null : n / 10_000);
        return {
          venue: 'jupiter',
          market: m.marketId,
          title: row.title ?? row.metadata?.title ?? null,
          yesCents: cents(m.pricing?.buyYesPriceUsd),
          noCents: cents(m.pricing?.buyNoPriceUsd),
          tradable: m.status === 'open' && m.tradable !== false,
          endTs: null,
        };
      });
    },
  };
  const settled = await Promise.all(
    Object.entries(loaders).map(async ([venue, load]) => {
      try {
        return { venue, status: 'ok' as const, rows: (await load()).slice(0, limit) };
      } catch (e) {
        return {
          venue,
          status: 'blocked' as const,
          error: e instanceof PredictionError ? e.message : 'Venue read unavailable',
          rows: [],
        };
      }
    }),
  );
  return c.json({
    data: settled.flatMap((v) => v.rows),
    venues: settled.map(({ rows, ...v }) => ({ ...v, count: rows.length })),
  });
});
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
const listFilters = (input: z.infer<typeof discovery>) => ({
  creator: input.creator,
  includeClosed: input.includeClosed === 'true',
});
predictRoutes.get('/predict/:venue/events', async (c) => {
  const v = venueOf(c.req.param('venue')),
    input = discovery.parse(c.req.query());
  switch (v) {
    case 'jupiter':
      return c.json(await jupiter.events(input, verifiedCountry(c.req.raw.headers)));
    case 'pmamm':
      return c.json({ data: await pmamm.events(listFilters(input)) });
    case 'triad':
      return c.json({ data: await triad.events(listFilters(input)) });
    case 'world':
      return c.json(await world.events(input));
  }
});
predictRoutes.get('/predict/:venue/events/:event', async (c) => {
  const v = venueOf(c.req.param('venue')),
    event = id.parse(c.req.param('event'));
  switch (v) {
    case 'jupiter':
      return c.json(await jupiter.event(event, verifiedCountry(c.req.raw.headers)));
    case 'pmamm':
      return c.json(await pmamm.event(event));
    case 'triad':
      return c.json(await triad.event(event));
    case 'world':
      return c.json(await world.event(event));
  }
});
predictRoutes.get('/predict/:venue/markets', async (c) => {
  const v = venueOf(c.req.param('venue')),
    input = discovery.parse(c.req.query());
  switch (v) {
    case 'jupiter':
      return c.json({ markets: await jupiter.markets(input, verifiedCountry(c.req.raw.headers)) });
    case 'pmamm':
      return c.json({
        markets: input.event
          ? (await pmamm.event(input.event)).markets
          : await pmamm.markets(listFilters(input)),
      });
    case 'triad':
      return c.json({
        markets: input.event
          ? (await triad.event(input.event)).markets
          : await triad.markets(listFilters(input)),
      });
    case 'world': {
      if (input.event) return c.json({ markets: (await world.event(input.event)).markets });
      const page = await world.markets(input);
      return c.json({ markets: page.data, pagination: page.pagination });
    }
  }
});
predictRoutes.get('/predict/:venue/markets/:market', async (c) => {
  const v = venueOf(c.req.param('venue')),
    market = id.parse(c.req.param('market'));
  switch (v) {
    case 'jupiter':
      return c.json(await jupiter.market(market, verifiedCountry(c.req.raw.headers)));
    case 'pmamm':
      return c.json(await pmamm.market(market));
    case 'triad':
      return c.json(await triad.market(market));
    case 'world':
      return c.json(await world.market(market));
  }
});
predictRoutes.get('/predict/:venue/prices', async (c) => {
  const v = venueOf(c.req.param('venue')),
    market = id.parse(c.req.query('market'));
  switch (v) {
    case 'jupiter':
      return c.json(await jupiter.prices(market, verifiedCountry(c.req.raw.headers)));
    case 'pmamm':
      return c.json(await pmamm.prices(market));
    case 'triad':
      return c.json(await triad.prices(market));
    case 'world':
      return world.refuse('prices');
  }
});
predictRoutes.get('/predict/:venue/quote', async (c) => {
  const v = venueOf(c.req.param('venue'));
  const { action, ...rest } = c.req.query();
  const input = {
    ...trade.parse(rest),
    action: z.enum(['buy', 'sell']).default('buy').parse(action),
  };
  switch (v) {
    case 'jupiter':
      return c.json(await jupiter.quote(input, verifiedCountry(c.req.raw.headers)));
    case 'pmamm':
      return c.json(await pmamm.quote(input));
    case 'triad':
      return c.json(await triad.quote(input));
    case 'world':
      return world.refuse('trade');
  }
});
for (const action of ['buy', 'sell'] as const)
  predictRoutes.post(`/predict/:venue/${action}`, async (c) => {
    const v = venueOf(c.req.param('venue')!),
      input = { ...trade.extend({ owner }).parse(await c.req.json()), action };
    switch (v) {
      case 'jupiter':
        return c.json(await jupiter.buildTrade(input, verifiedCountry(c.req.raw.headers)));
      case 'pmamm':
        return c.json(await pmamm.buildTrade(input));
      case 'triad':
        return c.json(await triad.buildTrade(input));
      case 'world':
        return world.refuse('trade');
    }
  });
predictRoutes.get('/predict/:venue/positions', async (c) => {
  const v = venueOf(c.req.param('venue')),
    wallet = owner.parse(c.req.query('owner'));
  switch (v) {
    case 'jupiter':
      return c.json(
        await jupiter.positions(
          wallet,
          verifiedCountry(c.req.raw.headers),
          z
            .object({
              start: z.coerce.number().int().min(0).default(0),
              end: z.coerce.number().int().min(1).default(100),
            })
            .parse(c.req.query()),
        ),
      );
    case 'pmamm':
      return c.json({ data: await pmamm.positions(wallet) });
    case 'triad':
      return c.json(await triad.positions(wallet));
    case 'world':
      return c.json(await world.positions(wallet));
  }
});
predictRoutes.post('/predict/:venue/claim', async (c) => {
  const v = venueOf(c.req.param('venue')),
    input = claim.parse(await c.req.json());
  switch (v) {
    case 'jupiter':
      return c.json(
        await jupiter.buildClaim(
          { owner: input.owner, position: owner.parse(input.position) },
          verifiedCountry(c.req.raw.headers),
        ),
      );
    case 'pmamm':
      return c.json(await pmamm.buildClaim({ owner: input.owner, market: id.parse(input.market) }));
    case 'triad':
      return c.json(await triad.buildClaim({ owner: input.owner, market: id.parse(input.market) }));
    case 'world':
      return world.refuse('claim');
  }
});
