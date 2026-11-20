/**
 * Words and figures for the Strategy Market screens (2026-11-18). Pure, so the plain-English rules and the verdict copy
 * are tested once rather than re-spelled on every screen.
 *
 * The rule text mirrors `summarize()` in `server/src/strategy-market/rules.ts`, split into chips: one chip per thing a
 * reader checks (what it trades, each entry condition, the side and size, each exit).
 */
import { money, percent as signedPercent } from '@/format';
import type { Condition, InstrumentKind, Rules, StrategyPrice, Verdict } from './api';

/** A ratio such as a deflated Sharpe, to fixed decimals. A ratio is not money. */
export function ratio(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return n.toFixed(digits).replace('-', '−');
}

/** `19.1%`, unsigned: a drawdown or a share, which has no direction. */
export function plainPct(n: number | null | undefined, digits = 1): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return signedPercent(Math.abs(n), { digits, explicitSign: false });
}

/** `+4.1%` / `−9.5%`. */
export function returnPct(n: number | null | undefined, digits = 1): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return signedPercent(n, { digits, explicitSign: true });
}

export function priceLabel(p: StrategyPrice | null | undefined): string {
  if (!p) return 'Not priced';
  if (p.kind === 'monthly') return p.usdc === 0 ? 'Free' : `${money(p.usdc)} a month`;
  return `${p.pctOfProfit}% of profit`;
}

export function priceShort(p: StrategyPrice | null | undefined): string {
  if (!p) return 'Not priced';
  if (p.kind === 'monthly') return p.usdc === 0 ? 'Free' : `${money(p.usdc)}/mo`;
  return `${p.pctOfProfit}% profit`;
}

/** How long the forward record has run. Under a day is said as such rather than as "0 days". */
export function daysLive(d: number): string {
  if (!Number.isFinite(d) || d <= 0) return 'Not started';
  if (d < 1) return 'Under a day live';
  const n = Math.floor(d);
  return `${n} day${n === 1 ? '' : 's'} live`;
}

export const KIND_LABEL: Record<InstrumentKind, string> = { xstock: 'Stocks', perp: 'Perps', sol: 'SOL' };

export const VERDICT_LABEL: Record<Verdict, string> = { robust: 'Robust', fragile: 'Fragile', 'likely luck': 'Likely luck' };

/** What each verdict means, for someone who has never heard of a deflated Sharpe. */
export const VERDICT_MEANING: Record<Verdict, string> = {
  robust:
    'It still looks good after counting every version that was tried, and it made money on the part of history it was not tuned on. That is the most a backtest can say.',
  fragile:
    'There may be something here, but the record is too short or too close to chance to tell yet. Watch the live record before trusting it.',
  'likely luck':
    'A result like this is what trying enough versions produces by chance. Treat the backtest as noise until the live record says otherwise.',
};

/** The instrument a strategy trades, as the logo lookup and the order sheet name it. */
export function instrumentSymbol(label: string, kind: InstrumentKind): string {
  return kind === 'perp' ? label.replace(/-PERP$/, '') : label;
}

const pct = (n: number) => `${Number(n.toFixed(4))}%`;

export function conditionText(c: Condition): string {
  switch (c.type) {
    case 'ma_cross':
      return `${c.fast}-bar ${c.ma.toUpperCase()} crosses ${c.direction} the ${c.slow}-bar`;
    case 'price_vs_ma':
      return `Close ${c.relation} its ${c.period}-bar ${c.ma.toUpperCase()}`;
    case 'rsi':
      return `RSI(${c.period}) ${c.op} ${c.value}`;
    case 'pct_move':
      return c.op === 'above' ? `Up at least ${pct(c.pct)} over ${c.bars} bars` : `Moved at most ${pct(c.pct)} over ${c.bars} bars`;
    case 'breakout':
      return c.direction === 'high' ? `Close breaks the ${c.bars}-bar high` : `Close breaks the ${c.bars}-bar low`;
    case 'funding':
      return c.op === 'positive'
        ? 'Funding positive (longs pay)'
        : c.op === 'negative'
          ? 'Funding negative (shorts pay)'
          : `Funding ${c.op} ${pct(c.ratePct ?? 0)} an hour`;
  }
}

export function instrumentText(r: Rules): string {
  const i = r.instrument;
  const what = i.kind === 'xstock' ? i.symbol : i.kind === 'perp' ? `${i.market}-PERP on Phoenix` : 'SOL';
  return `${what}, ${r.timeframe} bars`;
}

/** The rules as chips, in the order a reader checks them. */
export function ruleChips(r: Rules): { group: 'trades' | 'when' | 'size' | 'exit'; text: string }[] {
  const out: { group: 'trades' | 'when' | 'size' | 'exit'; text: string }[] = [{ group: 'trades', text: instrumentText(r) }];
  for (const c of r.entry.all) out.push({ group: 'when', text: conditionText(c) });
  const verb = r.side === 'long' ? 'Long' : 'Short';
  out.push({ group: 'size', text: `${verb} ${r.sizePct}% of budget${r.leverage > 1 ? ` at ${r.leverage}x` : ''}` });
  if (r.exits.takeProfitPct !== undefined) out.push({ group: 'exit', text: `Take profit ${pct(r.exits.takeProfitPct)}` });
  if (r.exits.stopPct !== undefined) out.push({ group: 'exit', text: `Stop ${pct(r.exits.stopPct)}` });
  if (r.exits.trailingPct !== undefined) out.push({ group: 'exit', text: `Trail ${pct(r.exits.trailingPct)}` });
  if (r.exits.timeStopBars !== undefined) out.push({ group: 'exit', text: `Exit after ${r.exits.timeStopBars} bars` });
  return out;
}

/** A Solana explorer link for an anchor's transaction, on the cluster the anchor names. */
export function explorerTx(signature: string, cluster: string, localRpc: string): string {
  const sig = encodeURIComponent(signature);
  if (cluster === 'solana-mainnet') return `https://explorer.solana.com/tx/${sig}`;
  if (cluster === 'solana-devnet') return `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
  return `https://explorer.solana.com/tx/${sig}?cluster=custom&customUrl=${encodeURIComponent(localRpc)}`;
}

/** `9eb1…919c`. */
export function shortHash(h: string | null | undefined, lead = 6, tail = 4): string {
  if (!h) return '—';
  return h.length <= lead + tail + 1 ? h : `${h.slice(0, lead)}…${h.slice(-tail)}`;
}

/** What a signal in the record says, in a line. */
export function signalLine(kind: string, body: Record<string, unknown>): string {
  const num = (k: string) => (typeof body[k] === 'number' ? (body[k] as number) : Number(body[k]));
  const priced = Number.isFinite(num('price')) && num('price') > 0;
  switch (kind) {
    case 'listed':
      return body.sealed === false ? 'Listed with open rules' : 'Listed with sealed rules';
    case 'entry':
      return `${body.side === 'short' ? 'Short' : 'Buy'}${priced ? ` at ${money(num('price'), { fractionDigits: num('price') < 1 ? 4 : 2 })}` : ''}`;
    case 'exit': {
      const net = num('netPct');
      return `Closed${priced ? ` at ${money(num('price'), { fractionDigits: num('price') < 1 ? 4 : 2 })}` : ''}${Number.isFinite(net) ? `, ${returnPct(net, 2)} on margin` : ''}`;
    }
    case 'unlisted':
      return 'Unlisted';
    default:
      return kind;
  }
}

/** A number typed into a field, or undefined when the field is empty or not a positive number. */
export function typedPositive(s: string): number | undefined {
  const t = s.replace(/[$,\s]/g, '');
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/**
 * A listing's price split three ways (2026-11-20): what the subscriber pays (the creator's price, never more), XORR's
 * marketplace share of it, and what the creator keeps. A share-of-profit price splits into shares of the profit. Null
 * when the listing has no price, or the server did not say what the marketplace share is: then nothing is guessed.
 */
export type PriceSplit =
  | { kind: 'monthly'; pays: number; marketFee: number; creatorGets: number; marketFeePct: number }
  | { kind: 'performance'; paysPct: number; marketFeePctOfProfit: number; creatorGetsPct: number; marketFeePct: number };

export function priceSplit(p: StrategyPrice | null | undefined, marketFeePct: number | null | undefined): PriceSplit | null {
  if (!p || marketFeePct === null || marketFeePct === undefined || !Number.isFinite(marketFeePct)) return null;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  if (p.kind === 'monthly') {
    const fee = r2((p.usdc * marketFeePct) / 100);
    return { kind: 'monthly', pays: p.usdc, marketFee: fee, creatorGets: r2(p.usdc - fee), marketFeePct };
  }
  const fee = r2((p.pctOfProfit * marketFeePct) / 100);
  return { kind: 'performance', paysPct: p.pctOfProfit, marketFeePctOfProfit: fee, creatorGetsPct: r2(p.pctOfProfit - fee), marketFeePct };
}

/** `30 days`, `6 months`, `2 years`: a try's window, said the way a person picks it. */
export function windowLabel(days: number): string {
  if (days % 365 === 0) return `${days / 365} year${days === 365 ? '' : 's'}`;
  if (days % 30 === 0 && days >= 60) return `${days / 30} months`;
  return `${days} days`;
}

/** Why a copy ended, in a few words. */
export function endedReason(reason: string | null | undefined): string {
  switch (reason) {
    case 'unsubscribed':
      return 'Stopped by you';
    case 'stop_loss':
      return 'Hit your stop';
    case 'unlisted':
      return 'Creator unlisted it';
    default:
      return reason ? reason.replace(/_/g, ' ') : 'Ended';
  }
}
