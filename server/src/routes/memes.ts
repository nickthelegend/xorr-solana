/** Auth/rate limiting is applied by app.ts. Builds and sends use the authenticated wallet. */
import { Hono, type Context } from 'hono';
import { z, ZodError } from 'zod';
import { mintKey, rawAmount, connection, MemeError } from '../venues/memes/shared.js';
import * as memes from '../venues/memes/index.js';
import bs58 from 'bs58';
import { recordedTrade, registerTrade, sendPreparedTrade } from '../trade/orders.js';
import { TradePendingError } from '../trade/sender.js';
export const memesRoutes = new Hono();
const mint = z
  .string()
  .max(44)
  .refine((s) => {
    try {
      mintKey(s);
      return true;
    } catch {
      return false;
    }
  });
const trade = z.discriminatedUnion('action', [
  z
    .object({
      mint,
      action: z.literal('buy'),
      sol: z
        .string()
        .regex(/^\d+(\.\d{1,9})?$/)
        .max(25)
        .refine((s) => {
          try {
            rawAmount(s, 9);
            return true;
          } catch {
            return false;
          }
        }),
      slippageBps: z.number().int().min(0).max(1000).optional(),
    })
    .strict(),
  z
    .object({
      mint,
      action: z.literal('sell'),
      percent: z.union([z.literal(25), z.literal(50), z.literal(100)]),
      slippageBps: z.number().int().min(0).max(1000).optional(),
    })
    .strict(),
]);
async function wallet(c: Context) {
  const { requireWallet } = await import('./wallet-context.js');
  const w = await requireWallet(c);
  if (w.cluster !== 'solana-mainnet' && w.cluster !== 'mainnet-beta')
    throw new MemeError('Connect a Solana mainnet wallet to trade memes', 409);
  return w.address;
}
memesRoutes.onError((e, c) => {
  if (e instanceof ZodError || e instanceof SyntaxError)
    return c.json({ error: 'Invalid memes request' }, 400);
  if (e instanceof TradePendingError)
    return c.json(
      { error: 'confirmation_pending', signature: e.signature, message: e.message },
      409,
    );
  if (e instanceof MemeError) return c.json({ error: e.message }, e.status);
  if (/^Setup required: [A-Z_]+$/.test(e.message)) return c.json({ error: e.message }, 409);
  return c.json(
    {
      error:
        'Live memes API/RPC or unsigned simulation unavailable; refresh and review before signing',
    },
    502,
  );
});
memesRoutes.get('/memes/presets', (c) =>
  c.json({
    buySol: memes.QUICK_BUY_SOL,
    sellPercent: [25, 50, 100],
    editable: true,
    signing: 'wallet',
    chain: 'solana',
  }),
);
memesRoutes.get('/memes/feed', async (c) => {
  const q = z
    .object({
      kind: z.enum(['trending', 'new']).default('trending'),
      page: z.coerce.number().int().min(1).max(10).default(1),
    })
    .parse(c.req.query());
  return c.json(await memes.feed(q.kind, q.page));
});
/**
 * A token's market from the feeds this process already holds (2026-11-20). GeckoTerminal's keyless API allows about ten
 * calls a minute, so a token read is sometimes refused while the same token sits, priced a minute ago, in the trending
 * or new feed. Said as the feed it came from; null when the token is in neither.
 */
async function fromFeeds(key: string) {
  const feeds = await Promise.allSettled([memes.feed('trending'), memes.feed('new')]);
  for (const f of feeds) {
    if (f.status !== 'fulfilled') continue;
    const row = f.value.pools.find((p) => p.mint === key);
    if (row)
      return {
        mint: key,
        pool: row.pool,
        name: row.name,
        symbol: row.symbol,
        priceUsd: row.priceUsd,
        marketCapUsd: row.marketCapUsd,
        fdvUsd: row.fdvUsd ?? null,
        liquidityUsd: row.liquidityUsd,
        imageUrl: row.imageUrl ?? null,
        observedAt: f.value.observedAt,
        source: 'GeckoTerminal feed',
      };
  }
  return null;
}

memesRoutes.get('/memes/tokens/:mint', async (c) => {
  const key = mint.parse(c.req.param('mint'));
  const [read, safety] = await Promise.allSettled([memes.token(key), memes.safety(key)]);
  const fallback = read.status === 'rejected' ? await fromFeeds(key).catch(() => null) : null;
  const market: PromiseSettledResult<unknown> =
    read.status === 'fulfilled' ? read : fallback ? { status: 'fulfilled', value: fallback } : read;
  if (market.status === 'rejected' && safety.status === 'rejected')
    throw new MemeError('Token market and safety evidence unavailable');
  return c.json({
    mint: key,
    market: market.status === 'fulfilled' ? market.value : null,
    safety: safety.status === 'fulfilled' ? safety.value : null,
    chain: 'solana',
    unavailable: [
      market.status === 'rejected' ? 'GeckoTerminal market data' : null,
      safety.status === 'rejected' ? 'On-chain safety' : null,
    ].filter(Boolean),
  });
});
memesRoutes.get('/memes/tokens/:mint/safety', async (c) =>
  c.json(await memes.safety(mint.parse(c.req.param('mint')))),
);
memesRoutes.get('/memes/pools/:pool/chart', async (c) =>
  c.json(await memes.chart(mint.parse(c.req.param('pool')))),
);
memesRoutes.get('/memes/tokens/:mint/balance', async (c) =>
  c.json(await memes.balance(await wallet(c), mint.parse(c.req.param('mint')))),
);
memesRoutes.post('/memes/prepare', async (c) => {
  const body = trade.parse(await c.req.json()),
    owner = await wallet(c),
    result = await memes.buildTrade({ ...body, owner });
  // Booked in the trade history once the chain confirms it, as an order through /trade/prepare is.
  const fill = {
    kind: 'memes' as const,
    market: body.mint,
    venue: String(result.venue ?? 'jupiter').toLowerCase(),
    side: body.action,
    amount: body.action === 'buy' ? body.sol : String(body.percent),
    amountUnit: body.action === 'buy' ? 'SOL' : '%',
    mint: body.mint,
  };
  return c.json({ ...result, tradeId: await registerTrade(owner, result, undefined, fill) });
});
memesRoutes.post('/memes/send', async (c) => {
  const body = z
    .object({
      tradeId: z.string().uuid(),
      transaction: z
        .string()
        .min(1)
        .max(1700)
        .regex(/^[A-Za-z0-9+/]+={0,2}$/),
    })
    .strict()
    .parse(await c.req.json());
  const owner = await wallet(c),
    receipt = await sendPreparedTrade(
      owner,
      body.tradeId,
      Buffer.from(body.transaction, 'base64'),
      await connection(),
    );
  memes.recordLatency(owner, receipt);
  return c.json(receipt);
});
memesRoutes.get('/memes/latency', async (c) => c.json(memes.latencyReport(await wallet(c))));

memesRoutes.get('/memes/status/:signature', async (c) => {
  const owner = await wallet(c);
  const signature = z
    .string()
    .min(64)
    .max(90)
    .refine((s) => {
      try {
        return bs58.decode(s).length === 64;
      } catch {
        return false;
      }
    })
    .parse(c.req.param('signature'));
  const receipt = await recordedTrade(owner, signature);
  if (receipt) return c.json({ signature, status: 'confirmed', receipt });
  const status = (
    await (await connection()).getSignatureStatus(signature, { searchTransactionHistory: true })
  ).value;
  return c.json({
    signature,
    status: status?.err
      ? 'failed'
      : status?.confirmationStatus === 'confirmed' || status?.confirmationStatus === 'finalized'
        ? 'confirmed'
        : 'pending',
    slot: status?.slot ?? null,
    receipt: null,
  });
});
