/** One wallet-bound entry point for the shared order sheet. Never accesses signing keys. */
import { Hono } from 'hono';
import { z, ZodError } from 'zod';
import { PublicKey } from '@solana/web3.js';
import { requireWallet } from './wallet-context.js';
import { mainnetConnection } from '../venues/perps/shared.js';
import { venueOf, venueIds } from '../venues/perps/index.js';
import { registerMessage, submitMessage, messageStatus } from '../venues/perps/message-orders.js';
import {
  registerCosigned,
  submitCosigned,
  cosignedStatus,
} from '../venues/perps/cosigned-orders.js';
import * as phoenixPerps from '../venues/perps/phoenix.js';
import * as jupiterPerps from '../venues/perps/jupiter.js';
import { onboarding } from '../venues/perps/onboarding.js';
import { jupiter, pmamm, triad } from '../venues/predict/index.js';
import { devnetConnection } from '../venues/predict/pmamm.js';
import { gate, verifiedCountry } from '../venues/predict/compliance.js';
import { rawAmount, PredictionError } from '../venues/predict/shared.js';
import { buildTrade } from '../venues/memes/trade.js';
import { quoteJupiter, prepareJupiterTrade } from '../trade/jupiter.js';
import { tradableToken } from '../venues/tradable-token.js';
import { fromUiAmount, readMintScale } from '../solana/balances.js';
import {
  registerTrade,
  sendPreparedTrade,
  recordedTrade,
  type TradeCluster,
} from '../trade/orders.js';
import { TradePendingError } from '../trade/sender.js';
import type { PreparedTrade } from '../trade/pipeline.js';
import type { FillOrder } from '../trade/fills.js';

const common = {
  market: z.string().trim().min(1).max(150),
  slippageBps: z.number().int().min(0).max(1000),
};
const amount = z
  .string()
  .regex(/^\d{1,12}(?:\.\d{1,9})?$/)
  .refine((v) => Number(v) > 0);
export const orderInput = z
  .discriminatedUnion('kind', [
    z
      .object({ kind: z.literal('stocks'), ...common, action: z.enum(['buy', 'sell']), amount })
      .strict(),
    z
      .object({
        kind: z.literal('memes'),
        ...common,
        action: z.enum(['buy', 'sell']),
        amount,
        percent: z.union([z.literal(25), z.literal(50), z.literal(100)]).optional(),
      })
      .strict(),
    z
      .object({
        kind: z.literal('perps'),
        ...common,
        venue: z.enum(venueIds),
        action: z.enum(['long', 'short', 'close', 'tpsl', 'deposit', 'withdraw']),
        amount,
        leverage: z.number().finite().min(1).max(1000),
        traderPdaIndex: z.number().int().min(0).max(255).optional(),
        subaccountIndex: z.number().int().min(0).max(255).optional(),
        position: z.string().min(32).max(44).optional(),
        takeProfit: z.number().finite().positive().optional(),
        stopLoss: z.number().finite().positive().optional(),
      })
      .strict(),
    z
      .object({
        kind: z.literal('predict'),
        ...common,
        // Triad (2026-11-14) through the same prepare, sign and send path, so its fills are booked like the others'.
        venue: z.enum(['pmamm', 'jupiter', 'triad']),
        action: z.enum(['yes', 'no', 'claim', 'lp-deposit', 'lp-withdraw', 'redeem-pair']),
        amount,
        position: z.string().min(32).max(44).optional(),
        // XORR Markets in test mUSDC (2026-11-29). Devnet is pm-AMM only; the builder also checks the XORR creator.
        cluster: z.enum(['mainnet-beta', 'devnet']).optional(),
      })
      .strict(),
  ])
  .superRefine((input, ctx) => {
    const refuse = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (input.kind === 'memes' && input.action === 'sell' && input.percent == null)
      refuse('Sell requires percent');
    if (input.kind === 'perps') {
      if (input.action === 'deposit' || input.action === 'withdraw') {
        if (!['phoenix', 'jupperps'].includes(input.venue)) refuse('Collateral adjustment unavailable at this venue');
        if (input.venue === 'jupperps' && !input.position) refuse('Select a Jupiter position');
        if (!/^\d+(?:\.\d{1,6})?$/.test(input.amount) || Number(input.amount) > 1e7)
          refuse('Collateral must be at most 10 million USDC with up to six decimals');
      }
      if (Number(input.amount) > 1e9) refuse('Sizing budget exceeds venue limit');
      if (input.action === 'tpsl' && input.takeProfit == null && input.stopLoss == null)
        refuse('Choose a take profit or stop loss');
      if (input.action !== 'tpsl' && (input.takeProfit != null || input.stopLoss != null))
        refuse('TP/SL requires a separate position review');
    }
    if ((input.kind === 'stocks' && input.action === 'buy') || input.kind === 'predict') {
      if (!/^\d+(?:\.\d{1,6})?$/.test(input.amount)) refuse('USDC supports at most six decimals');
    }
    if (input.kind === 'stocks' && input.action === 'buy' && Number(input.amount) > 100_000)
      refuse('Stock order exceeds limit');
    if (
      input.kind === 'predict' &&
      input.venue === 'jupiter' &&
      input.action !== 'claim' &&
      (Number(input.amount) < 5 || Number(input.amount) > 250)
    )
      refuse('Jupiter buy size must be 5–250 USDC');
    if (input.kind === 'predict' && ['lp-deposit', 'lp-withdraw', 'redeem-pair'].includes(input.action) && input.venue !== 'pmamm')
      refuse('Liquidity is available only on pm-AMM');
    if (input.kind === 'predict' && input.cluster === 'devnet' && input.venue !== 'pmamm')
      refuse('Devnet trading is only open on XORR Markets');
  });
export const tradeRoutes = new Hono();
tradeRoutes.onError((e, c) => {
  if (e instanceof ZodError || e instanceof SyntaxError)
    return c.json({ error: 'Invalid trade request' }, 400);
  if (e instanceof TradePendingError)
    return c.json({ error: 'confirmation_pending', signature: e.signature }, 409);
  if (e instanceof PredictionError) return c.json({ error: e.message }, e.status);
  if (e.message.startsWith('Jupiter TP/SL requires')) return c.json({ error: e.message }, 409);
  if (e.message.startsWith('Setup required:')) return c.json({ error: e.message }, 409);
  // Upstream errors can contain credential-bearing RPC URLs.
  return c.json(
    {
      error:
        'Trade unavailable. Check wallet funds, venue onboarding and live simulation, then review again.',
    },
    409,
  );
});
async function wallet(c: Parameters<typeof requireWallet>[0]) {
  const w = await requireWallet(c);
  if (!['solana-mainnet', 'mainnet-beta'].includes(w.cluster))
    throw new Error('Connect a Solana mainnet wallet');
  return w.address;
}
tradeRoutes.post('/trade/prepare', async (c) => {
  const input = orderInput.parse(await c.req.json()),
    owner = await wallet(c);
  let prepared: PreparedTrade;
  let metadata: Record<string, unknown> = {};
  // What the person asked for, booked in their trade history once the chain confirms it.
  let fill: FillOrder | undefined;
  // Devnet only for XORR Markets in test mUSDC; every other order is mainnet.
  const cluster: TradeCluster =
    input.kind === 'predict' && input.cluster === 'devnet' ? 'devnet' : 'mainnet-beta';
  if (input.kind === 'stocks') {
    const token = tradableToken(input.market);
    if (!token) throw new Error('Unknown stock');
    const conn = await mainnetConnection();
    const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
    const raw =
      input.action === 'buy'
        ? rawAmount(input.amount)
        : fromUiAmount(
            Number(input.amount),
            await readMintScale(new PublicKey(token.address), conn),
          );
    const q = await quoteJupiter({
      inputMint: input.action === 'buy' ? usdc : token.address,
      outputMint: input.action === 'buy' ? token.address : usdc,
      amount: raw.toString(),
      slippageBps: input.slippageBps,
      taker: owner,
      conn,
    });
    prepared = await prepareJupiterTrade({
      quote: q,
      taker: new PublicKey(owner),
      conn,
      mainnet: true,
    });
    fill = {
      kind: 'stocks',
      market: input.market,
      venue: 'jupiter',
      side: input.action,
      amount: input.amount,
      amountUnit: input.action === 'buy' ? 'USDC' : input.market,
      mint: token.address,
    };
    metadata = {
      venue: 'Jupiter',
      quote: {
        inAmount: q.inAmount,
        outAmount: q.outAmount,
        minimumOutRaw: q.otherAmountThreshold,
      },
    };
  } else if (input.kind === 'memes') {
    if (input.action === 'sell' && !input.percent) throw new Error('Choose a sell percentage');
    const result = await buildTrade({
      owner,
      mint: input.market,
      action: input.action,
      ...(input.action === 'buy' ? { sol: input.amount } : { percent: input.percent }),
      slippageBps: input.slippageBps,
    });
    prepared = result;
    fill = {
      kind: 'memes',
      market: input.market,
      venue: String(result.venue ?? 'jupiter').toLowerCase(),
      side: input.action,
      amount: input.action === 'buy' ? input.amount : String(input.percent),
      amountUnit: input.action === 'buy' ? 'SOL' : '%',
      mint: input.market,
    };
    metadata = { venue: result.venue, quote: result.quote };
  } else if (input.kind === 'perps') {
    const venue = venueOf(input.venue);
    const base = {
      owner,
      market: input.market,
      position: input.position,
      traderPdaIndex: input.traderPdaIndex,
      subaccountIndex: input.subaccountIndex,
      slippageBps: input.slippageBps,
    };
    const build = () => {
      if (input.action === 'deposit' || input.action === 'withdraw') {
        const adapter = input.venue === 'phoenix' ? phoenixPerps : jupiterPerps;
        return adapter.buildCollateral({ ...base, usdc: Number(input.amount) }, input.action);
      }
      return input.action === 'close'
        ? venue.buildClose(base)
        : input.action === 'tpsl'
          ? venue.buildTpsl({
              ...base,
              takeProfit: input.takeProfit,
              stopLoss: input.stopLoss,
            })
          : venue.buildOpen({
              ...base,
              side: input.action,
              usd: Number(input.amount),
              leverage: input.leverage,
            });
    };
    let result: Awaited<ReturnType<typeof build>>;
    try {
      result = await build();
    } catch (e) {
      // An open that fails because the wallet is not set up on this venue answers with the
      // venue's structured onboarding steps (and their build routes), never a dead end.
      if (input.action === 'long' || input.action === 'short') {
        const state = await onboarding(input.venue, owner, {
          traderPdaIndex: input.traderPdaIndex,
          subaccountIndex: input.subaccountIndex,
          usd: Number(input.amount),
        }).catch(() => null);
        if (state && !state.canOpen)
          return c.json(
            {
              error: 'Venue onboarding required before this order',
              ...state,
            },
            409,
          );
      }
      throw e;
    }
    if ('signing' in result && result.signing === 'message')
      return c.json(await registerMessage(result));
    if ('signing' in result && result.signing === 'cosigned')
      return c.json(await registerCosigned(result));
    prepared = result;
    fill = {
      kind: 'perps',
      market: input.market,
      venue: input.venue,
      side: input.action,
      amount: input.amount,
      amountUnit: 'USDC',
      ...(input.action === 'long' || input.action === 'short' ? { leverage: input.leverage } : {}),
    };
    metadata = { venue: input.venue, quote: 'quote' in result ? result.quote : null };
  } else {
    const country = verifiedCountry(c.req.raw.headers);
    gate(input.venue, country);
    if (input.venue === 'jupiter' && c.req.header('x-xorr-prediction-eligibility') !== 'accepted')
      throw new PredictionError('Review and accept Jupiter eligibility before trading', 403);
    const result =
      input.action === 'lp-deposit' || input.action === 'lp-withdraw' || input.action === 'redeem-pair'
        ? await pmamm.buildLiquidity({ owner, market: input.market, action: input.action, amount: input.amount, cluster })
        : input.action === 'claim'
        ? input.venue === 'triad'
          ? await triad.buildClaim({ owner, market: input.market })
          : input.venue === 'pmamm'
          ? await pmamm.buildClaim({ owner, market: input.market, cluster })
          : await jupiter.buildClaim(
              { owner, position: z.string().min(32).parse(input.position) },
              country,
            )
        : input.venue === 'triad'
          ? await triad.buildTrade({
              owner,
              market: input.market,
              action: 'buy',
              side: input.action,
              amount: input.amount,
              slippageBps: input.slippageBps,
            })
          : input.venue === 'pmamm'
          ? await pmamm.buildTrade({
              owner,
              market: input.market,
              action: 'buy',
              side: input.action,
              amount: input.amount,
              slippageBps: input.slippageBps,
              cluster,
            })
          : await jupiter.buildTrade(
              {
                owner,
                market: input.market,
                action: 'buy',
                side: input.action,
                amount: input.amount,
                slippageBps: input.slippageBps,
              },
              country,
            );
    if (!('transaction' in result))
      return c.json({
        requiresClaim: false,
        message: 'This provider settles automatically.',
        fee: result.platformFee,
      });
    prepared = result;
    // Test-money fills are not booked in the mainnet trade history.
    fill =
      cluster === 'devnet' || ['lp-deposit', 'lp-withdraw', 'redeem-pair'].includes(input.action)
        ? undefined
        : {
            kind: 'predict',
            market: input.market,
            venue: input.venue,
            side: input.action,
            amount: input.amount,
            amountUnit: 'USDC',
          };
    metadata = {
      venue: input.venue,
      quote: 'quote' in result ? result.quote : null,
      ...(cluster === 'devnet' ? { cluster } : {}),
    };
  }
  return c.json({
    ...prepared,
    ...metadata,
    signWith: owner,
    tradeId: await registerTrade(
      owner,
      prepared,
      input.kind === 'predict' && input.venue === 'jupiter' ? 'jupiter' : undefined,
      fill,
      cluster,
    ),
  });
});

tradeRoutes.post('/trade/send', async (c) => {
  const body = z
    .object({
      tradeId: z.string().uuid(),
      transaction: z
        .string()
        .min(1)
        .max(2000)
        .regex(/^[A-Za-z0-9+/]+={0,2}$/),
    })
    .strict()
    .parse(await c.req.json());
  return c.json(
    await sendPreparedTrade(
      await wallet(c),
      body.tradeId,
      Buffer.from(body.transaction, 'base64'),
      // The order's own cluster, stored when it was prepared: a devnet order never reaches a mainnet RPC.
      (cluster) => (cluster === 'devnet' ? devnetConnection() : mainnetConnection()),
      {
        country: verifiedCountry(c.req.raw.headers),
        predictionEligibility: c.req.header('x-xorr-prediction-eligibility') === 'accepted',
      },
    ),
  );
});
tradeRoutes.get('/trade/status/:signature', async (c) => {
  const cluster = z
    .enum(['mainnet-beta', 'devnet'])
    .optional()
    .parse(c.req.query('cluster') || undefined);
  const owner = await wallet(c),
    signature = z
      .string()
      .regex(/^[1-9A-HJ-NP-Za-km-z]{64,90}$/)
      .parse(c.req.param('signature'));
  const receipt = await recordedTrade(owner, signature);
  if (receipt) return c.json({ status: 'confirmed', receipt });
  const status = (
    await (
      await (cluster === 'devnet' ? devnetConnection() : mainnetConnection())
    ).getSignatureStatus(signature, { searchTransactionHistory: true })
  ).value;
  return c.json({
    status: status?.err
      ? 'failed'
      : ['confirmed', 'finalized'].includes(status?.confirmationStatus ?? '')
        ? 'confirmed'
        : 'pending',
    receipt: null,
  });
});

tradeRoutes.post('/trade/message/send', async (c) => {
  const input = z
    .object({
      tradeId: z.string().uuid(),
      signature: z
        .string()
        .min(64)
        .max(90)
        .regex(/^[1-9A-HJ-NP-Za-km-z]+$/),
    })
    .strict()
    .parse(await c.req.json());
  return c.json(await submitMessage(await wallet(c), input.tradeId, input.signature));
});
/** Venue co-signed transactions (Jupiter Perps keeper, Phoenix registration): see cosigned-orders.ts. */
tradeRoutes.post('/trade/cosigned/send', async (c) => {
  const input = z
    .object({
      tradeId: z.string().uuid(),
      transaction: z
        .string()
        .min(1)
        .max(2000)
        .regex(/^[A-Za-z0-9+/]+={0,2}$/),
    })
    .strict()
    .parse(await c.req.json());
  return c.json(await submitCosigned(await wallet(c), input.tradeId, input.transaction));
});
tradeRoutes.get('/trade/cosigned/status/:tradeId', async (c) =>
  c.json(await cosignedStatus(await wallet(c), z.string().uuid().parse(c.req.param('tradeId')))),
);
tradeRoutes.get('/trade/message/status/:tradeId', async (c) =>
  c.json(await messageStatus(await wallet(c), z.string().uuid().parse(c.req.param('tradeId')))),
);
