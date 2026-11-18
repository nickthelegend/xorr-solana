/**
 * The Strategy Market's rules format (2026-11-18): a small, typed description of one trading strategy.
 *
 * Small on purpose. Every field is something the backtester and the forward runner evaluate the same way, bar by bar, on
 * real candles, and nothing here is free text a model could smuggle an instruction through: a strategy is an instrument,
 * a timeframe, up to five entry conditions that must all hold on a closed bar, a side, a size, a leverage and its exits.
 *
 * The model that turns a sentence into rules (`compose.ts`) only ever produces this shape, validated here before
 * anything reads it, and nothing it returns is executed.
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { canonical } from '../audit/log.js';
import { XSTOCKS } from '../venues/xstocks.js';

export const TIMEFRAMES = ['1h', '4h', '1d'] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];
export const TIMEFRAME_MS: Record<Timeframe, number> = { '1h': 3_600_000, '4h': 4 * 3_600_000, '1d': 86_400_000 };
/** Bars a year, for annualising. Every instrument here trades around the clock on-chain, xStock pools included. */
export const BARS_PER_YEAR: Record<Timeframe, number> = { '1h': 8760, '4h': 2190, '1d': 365 };

export const INSTRUMENT_KINDS = ['xstock', 'perp', 'sol'] as const;
export type InstrumentKind = (typeof INSTRUMENT_KINDS)[number];

const XSTOCK_SYMBOLS = Object.keys(XSTOCKS) as [string, ...string[]];

/**
 * What a strategy trades.
 *
 * Perps are Phoenix only for now: it is the one venue of the eight with a public candle and funding-rate history, and a
 * perp strategy whose backtest read one venue's prices while its forward record read another's would not be one
 * strategy. The other seven are BLOCKED on a candle source (docs/v2/STRATEGY-MARKET.md).
 */
export const InstrumentSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('xstock'), symbol: z.enum(XSTOCK_SYMBOLS) }).strict(),
  z
    .object({
      kind: z.literal('perp'),
      market: z
        .string()
        .transform((s) => s.trim().toUpperCase().replace(/-PERP$/, ''))
        .pipe(z.string().regex(/^[A-Z0-9]{2,12}$/, 'a market symbol such as SOL, BTC or ETH')),
      venue: z.literal('phoenix'),
    })
    .strict(),
  z.object({ kind: z.literal('sol') }).strict(),
]);
export type Instrument = z.infer<typeof InstrumentSchema>;

const MA = z.enum(['sma', 'ema']);
const int = (min: number, max: number) => z.number().int().min(min).max(max);

/** One entry condition, evaluated on a CLOSED bar. All of a strategy's conditions must hold on the same bar. */
export const ConditionSchema = z.discriminatedUnion('type', [
  /** The fast average crossed the slow one on this bar (it was on the other side one bar ago). */
  z.object({ type: z.literal('ma_cross'), ma: MA, fast: int(2, 200), slow: int(3, 400), direction: z.enum(['above', 'below']) }).strict(),
  /** The close sits above or below a moving average. */
  z.object({ type: z.literal('price_vs_ma'), ma: MA, period: int(2, 400), relation: z.enum(['above', 'below']) }).strict(),
  /** Wilder's RSI above or below a level. */
  z.object({ type: z.literal('rsi'), period: int(2, 100), op: z.enum(['above', 'below']), value: z.number().min(1).max(99) }).strict(),
  /** The close moved at least (`above`) or at most (`below`) `pct` percent over the last `bars` bars. */
  z.object({ type: z.literal('pct_move'), bars: int(1, 200), op: z.enum(['above', 'below']), pct: z.number().min(-90).max(500) }).strict(),
  /** The close broke the highest high (or lowest low) of the previous `bars` bars, this bar excluded. */
  z.object({ type: z.literal('breakout'), bars: int(2, 400), direction: z.enum(['high', 'low']) }).strict(),
  /**
   * The perp's average hourly funding rate over the bar, in percent an hour (Phoenix publishes 0.0013 for 0.0013%).
   * Positive means longs pay shorts. `above`/`below` compare against `ratePct`.
   */
  z
    .object({
      type: z.literal('funding'),
      op: z.enum(['positive', 'negative', 'above', 'below']),
      ratePct: z.number().min(-1).max(1).optional(),
    })
    .strict(),
]);
export type Condition = z.infer<typeof ConditionSchema>;

export const ExitsSchema = z
  .object({
    /** Close when price has moved this far in the position's favour, in percent of the entry price. */
    takeProfitPct: z.number().min(0.1).max(1000).optional(),
    /** Close when price has moved this far against the position, in percent of the entry price. */
    stopPct: z.number().min(0.1).max(95).optional(),
    /** Close when price gives back this much from the best price since entry, in percent. */
    trailingPct: z.number().min(0.1).max(95).optional(),
    /** Close at the end of the bar this many bars after entry. */
    timeStopBars: int(1, 1000).optional(),
  })
  .strict();

export const RulesSchema = z
  .object({
    version: z.literal(1),
    instrument: InstrumentSchema,
    timeframe: z.enum(TIMEFRAMES),
    entry: z.object({ all: z.array(ConditionSchema).min(1).max(5) }).strict(),
    side: z.enum(['long', 'short']),
    /** Margin per entry, as a percent of the budget. */
    sizePct: z.number().min(1).max(100),
    /** 1 for spot. On a perp, capped by the venue's own maximum when the strategy is backtested and listed. */
    leverage: z.number().min(1).max(100).default(1),
    exits: ExitsSchema,
  })
  .strict()
  .superRefine((r, ctx) => {
    const perp = r.instrument.kind === 'perp';
    if (r.side === 'short' && !perp) {
      ctx.addIssue({ code: 'custom', path: ['side'], message: 'Only a perp can be shorted; xStocks and SOL are bought and sold.' });
    }
    if (r.leverage > 1 && !perp) {
      ctx.addIssue({ code: 'custom', path: ['leverage'], message: 'Leverage needs a perp; spot is 1x.' });
    }
    r.entry.all.forEach((cond, i) => {
      if (cond.type === 'funding' && !perp) {
        ctx.addIssue({ code: 'custom', path: ['entry', 'all', i], message: 'A funding condition needs a perp.' });
      }
      if (cond.type === 'funding' && (cond.op === 'above' || cond.op === 'below') && cond.ratePct === undefined) {
        ctx.addIssue({ code: 'custom', path: ['entry', 'all', i, 'ratePct'], message: 'Say the funding rate to compare against.' });
      }
      if (cond.type === 'ma_cross' && cond.fast >= cond.slow) {
        ctx.addIssue({ code: 'custom', path: ['entry', 'all', i], message: 'The fast average must be shorter than the slow one.' });
      }
    });
    const e = r.exits;
    if (e.takeProfitPct === undefined && e.stopPct === undefined && e.trailingPct === undefined && e.timeStopBars === undefined) {
      ctx.addIssue({ code: 'custom', path: ['exits'], message: 'Give the strategy at least one exit.' });
    }
    if (perp && e.stopPct !== undefined && e.stopPct >= 100 / r.leverage) {
      ctx.addIssue({
        code: 'custom',
        path: ['exits', 'stopPct'],
        message: `At ${r.leverage}x a ${e.stopPct}% move is past liquidation; the stop has to be under ${(100 / r.leverage).toFixed(1)}%.`,
      });
    }
  });
export type Rules = z.infer<typeof RulesSchema>;

/** The instrument as one label: `NVDAx`, `SOL-PERP`, `SOL`. */
export function instrumentLabel(i: Instrument): string {
  return i.kind === 'xstock' ? i.symbol : i.kind === 'perp' ? `${i.market}-PERP` : 'SOL';
}

/** A digest of the rules alone: two strategies with the same rules are the same variant. */
export function rulesHash(rules: Rules): string {
  return createHash('sha256').update(canonical(rules)).digest('hex');
}

/**
 * The commitment a listing publishes: sha256 of a secret salt and the rules.
 *
 * A plain hash of so small a format could be found by trying candidates, which would unseal it. With the salt the hash
 * says nothing about the rules, and still proves later that they were never changed: the author can reveal both.
 */
export function rulesCommitment(rules: Rules, salt: string): string {
  return createHash('sha256').update(`${salt}:${canonical(rules)}`).digest('hex');
}

const pct = (n: number) => `${Number(n.toFixed(4))}%`;

function conditionText(c: Condition): string {
  switch (c.type) {
    case 'ma_cross':
      return `the ${c.fast}-bar ${c.ma.toUpperCase()} crosses ${c.direction} the ${c.slow}-bar ${c.ma.toUpperCase()}`;
    case 'price_vs_ma':
      return `the close is ${c.relation} its ${c.period}-bar ${c.ma.toUpperCase()}`;
    case 'rsi':
      return `RSI(${c.period}) is ${c.op} ${c.value}`;
    case 'pct_move':
      return c.op === 'above' ? `price rose at least ${pct(c.pct)} over ${c.bars} bars` : `price moved at most ${pct(c.pct)} over ${c.bars} bars`;
    case 'breakout':
      return c.direction === 'high' ? `the close breaks the ${c.bars}-bar high` : `the close breaks the ${c.bars}-bar low`;
    case 'funding':
      return c.op === 'positive'
        ? 'funding is positive (longs pay)'
        : c.op === 'negative'
          ? 'funding is negative (shorts pay)'
          : `funding is ${c.op} ${pct(c.ratePct ?? 0)} an hour`;
  }
}

/** The one-line plain-English summary, computed from the rules (never the model's own words about them). */
export function summarize(r: Rules): string {
  const exits: string[] = [];
  if (r.exits.takeProfitPct !== undefined) exits.push(`take profit at ${pct(r.exits.takeProfitPct)}`);
  if (r.exits.stopPct !== undefined) exits.push(`stop at ${pct(r.exits.stopPct)}`);
  if (r.exits.trailingPct !== undefined) exits.push(`trail ${pct(r.exits.trailingPct)}`);
  if (r.exits.timeStopBars !== undefined) exits.push(`exit after ${r.exits.timeStopBars} bars`);
  const verb = r.side === 'long' ? 'Buy' : 'Short';
  const lev = r.leverage > 1 ? ` at ${r.leverage}x` : '';
  return `${verb} ${instrumentLabel(r.instrument)} on the ${r.timeframe} chart${lev} with ${r.sizePct}% of the budget when ${r.entry.all
    .map(conditionText)
    .join(' and ')}; ${exits.join(', ')}.`;
}

/** The most bars any condition looks back, so a backtest knows how much warm-up its first tradable bar needs. */
export function warmupBars(r: Rules): number {
  let n = 2;
  for (const c of r.entry.all) {
    if (c.type === 'ma_cross') n = Math.max(n, c.slow * (c.ma === 'ema' ? 3 : 1) + 1);
    if (c.type === 'price_vs_ma') n = Math.max(n, c.period * (c.ma === 'ema' ? 3 : 1));
    if (c.type === 'rsi') n = Math.max(n, c.period * 3);
    if (c.type === 'pct_move') n = Math.max(n, c.bars + 1);
    if (c.type === 'breakout') n = Math.max(n, c.bars + 1);
  }
  return n;
}
