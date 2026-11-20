/**
 * The Strategy Market on the web (2026-11-19): the executor's shapes and the words and figures the pages say about them.
 * Pure, so the labels, the sorting and the form checks are tested once (strategies.test.ts) rather than re-spelled on
 * every page.
 *
 * Shapes are the executor's own (`server/src/strategy-market/routes.ts` and `store.ts#view`), as the phone reads them in
 * `src/strategyMarket/api.ts`. Nothing is smoothed: a strategy with no backtest arrives with `backtest: null`, sealed
 * rules arrive absent, and the pages say so rather than drawing a zero. The copy mirrors `src/strategyMarket/format.ts`.
 */
import { DASH, pct, usd } from "./format";

export type InstrumentKind = "xstock" | "perp" | "sol";
export type Verdict = "robust" | "fragile" | "likely luck";
export type Timeframe = "1h" | "4h" | "1d";
/** What the server sorts by. */
export type ServerSort = "forward_return" | "deflated_sharpe" | "days_live" | "subscribers" | "drawdown";
/** What the market offers: the server's sorts, plus newest first, which is ordered here from `firstListedAt`. */
export type MarketSort = ServerSort | "newest";

export type StrategyPrice = { kind: "monthly"; usdc: number } | { kind: "performance"; pctOfProfit: number };

export type Metrics = {
  totalReturnPct: number;
  cagrPct: number;
  sharpe: number;
  sortino: number;
  maxDrawdownPct: number;
  winRatePct: number;
  trades: number;
  exposurePct: number;
  sr: number;
  T: number;
  from: number;
  to: number;
};

export type Luck = {
  variantsTried: number;
  deflatedSharpe: number;
  luckBenchmarkSharpe: number;
  oosReturn: number;
  verdict: Verdict;
  why: string;
};

export type Condition =
  | { type: "ma_cross"; ma: "sma" | "ema"; fast: number; slow: number; direction: "above" | "below" }
  | { type: "price_vs_ma"; ma: "sma" | "ema"; period: number; relation: "above" | "below" }
  | { type: "rsi"; period: number; op: "above" | "below"; value: number }
  | { type: "pct_move"; bars: number; op: "above" | "below"; pct: number }
  | { type: "breakout"; bars: number; direction: "high" | "low" }
  | { type: "funding"; op: "positive" | "negative" | "above" | "below"; ratePct?: number };

export type Rules = {
  version: 1;
  instrument: { kind: "xstock"; symbol: string } | { kind: "perp"; market: string; venue: "phoenix" } | { kind: "sol" };
  timeframe: Timeframe;
  entry: { all: Condition[] };
  side: "long" | "short";
  sizePct: number;
  leverage: number;
  exits: { takeProfitPct?: number; stopPct?: number; trailingPct?: number; timeStopBars?: number };
};

export type WalkForward = {
  splitAt: number;
  inSample: Metrics;
  outOfSample: Metrics;
  outOfSampleAsWritten: Metrics;
  variantsSwept: number;
  chosenIsAsWritten: boolean;
};

export type BacktestReport = {
  instrument: string;
  timeframe: Timeframe;
  source: string;
  fundingSource: string | null;
  closeOnly: boolean;
  range: { from: number; to: number; bars: number; warmupBars: number };
  costs: { feePct: number; slippagePct: number; feeSource: string; fundingSource: string | null; liquidation: string | null; assumptions: string[] };
  metrics: Metrics;
  equity: [number, number][];
  walkForward: WalkForward;
};

export type ForwardStats = {
  daysLive: number;
  signals: number;
  closedTrades: number;
  wins: number;
  hitRatePct: number | null;
  returnPct: number;
  maxDrawdownPct: number;
  open: { side: string; entryPrice: number; markPrice: number | null; markedAt: string | null; unrealisedPct: number | null } | null;
  equity: [number, number][];
  lastSignalAt: string | null;
};

export type Signal = { seq: number; kind: "listed" | "entry" | "exit" | "unlisted" | string; at: string; body: Record<string, unknown>; hash: string };

export type StrategyView = {
  id: string;
  title: string;
  about: string | null;
  instrument: { kind: InstrumentKind; label: string };
  timeframe: Timeframe;
  side: "long" | "short";
  status: "draft" | "listed" | "unlisted";
  sealed: boolean;
  price: StrategyPrice | null;
  author: { wallet: string | null; isYou: boolean; agent: boolean };
  parentId: string | null;
  commitment: string | null;
  createdAt: string;
  firstListedAt: string | null;
  listedAt: string | null;
  subscribers: number;
  backtestCurrent: boolean;
  luck: Luck | null;
  forward: ForwardStats;
  runner: { lastPriceAt: string | null; lastError: string | null } | null;
  /** Present only for the author, or for anyone once the author listed it unsealed. */
  rules?: Rules;
  summary?: string;
  prompt?: string | null;
  /**
   * The marketplace's share of each creator fee, in percent, when the server sends it (being added beside the earnings
   * routes). Absent on an older server: the fee line is then left out rather than guessed.
   */
  marketFeePct?: number | null;
};

/** The list route carries the backtest's figures only; the detail route has the whole report. */
export type ListedStrategy = StrategyView & { backtest: Pick<BacktestReport, "metrics" | "range" | "source"> | null };
export type StrategyDetail = StrategyView & { backtest: BacktestReport | null; signals: Signal[] };
export type MarketList = { total: number; sort: ServerSort; strategies: ListedStrategy[] };

export type AnchorCheck = {
  seq: number;
  signature: string;
  cluster: string;
  slot: number | null;
  blockTime: string | null;
  ok: boolean;
  /** `match`, `mismatch`, `not_found`, `unreachable` or `other_cluster`, as `checkAnchor` judged it. */
  status?: string;
  why?: string;
  detail: string;
  recordedAt: string;
  explorerUrl?: string;
};

export type Verification = {
  strategyId: string;
  ok: boolean;
  /** What the anchors say, as the server judges them: none written yet, read back and matching, unreadable, or wrong. */
  anchorState?: "none" | "verified" | "unfindable" | "mismatch";
  cluster?: { key: string; rpcHost: string };
  verdict: string;
  chain: { ok: boolean; length: number; head?: string; brokenAt?: number; reason?: string };
  rulesCommitment: string | null;
  anchors: AnchorCheck[];
  method: { genesis: string; hash: string; anchor: string };
};

export type Limits = { maxUsdcPerTrade?: number; maxLeverage?: number; kinds?: InstrumentKind[]; dailyLossStopUsdc?: number };

export type Subscription = {
  id: string;
  strategyId: string;
  strategyTitle: string | null;
  instrument: { kind: InstrumentKind; label: string } | null;
  agentId: string | null;
  budgetUsdc: number;
  limits: Limits;
  autoExecute: boolean;
  price: StrategyPrice | null;
  status: "active" | "cancelled";
  paperPnlUsdc: number;
  startedAt: string;
  cancelledAt: string | null;
  cancelReason: string | null;
};

export type Delivery = {
  seq: number;
  outcome: "proposed" | "executed" | "ticket" | "noted" | "refused" | string;
  detail: string;
  proposalId: string | null;
  usd: number | null;
  signature: string | null;
  pnlUsdc: number | null;
  at: string;
};

export type MySubscription = Subscription & {
  strategy: StrategyView | null;
  fees: { owedUsdc: number; settledUsdc: number };
  deliveries: Delivery[];
};

/** A fee's split, where the server sends it: what the subscriber pays, XORR's marketplace share, and the creator's net. */
export type FeeParts = { gross?: number; marketFee?: number; net?: number };

export type Earnings = {
  /** The marketplace's share of creator fees, when the server sends it. */
  marketFeePct?: number | null;
  /** False while the server has no treasury address, so a settlement that owes the marketplace cannot be built. */
  treasuryConfigured?: boolean;
  asCreator: {
    accruedUsdc: number;
    settledUsdc: number;
    byStrategy: ({ strategyId: string; title: string; kind: string; accruedUsdc: number; settledUsdc: number; subscribers: number } & FeeParts)[];
  } & FeeParts;
  asSubscriber: {
    owedUsdc: number;
    fees: ({ id: string; strategyId: string; title: string; kind: string; period: string; usdc: number; status: string; at: string; marketFeePct?: number } & FeeParts)[];
  };
  settlement: string;
};

export type ComposeResult = { strategy: StrategyView; rules: Rules; title: string; summary: string; model: string; executed: false };
export type BacktestResult = { strategy: StrategyView; backtest: BacktestReport & { luck: Luck }; luck: Luck; executed: false };

// ── Labels ───────────────────────────────────────────────────────────────────

export const SORTS: readonly { value: MarketSort; label: string; hint: string }[] = [
  { value: "deflated_sharpe", label: "Skill score", hint: "Best record after counting every version tried" },
  { value: "forward_return", label: "Live return", hint: "Most made live since listing" },
  { value: "drawdown", label: "Shallowest drawdown", hint: "Smallest worst fall" },
  { value: "newest", label: "Newest", hint: "Most recently listed" },
  { value: "subscribers", label: "Subscribers", hint: "Most followed" },
];

export const KINDS: readonly { value: InstrumentKind; label: string }[] = [
  { value: "xstock", label: "Stocks" },
  { value: "perp", label: "Perps" },
  { value: "sol", label: "SOL" },
];

export const VERDICTS: readonly { value: Verdict; label: string }[] = [
  { value: "robust", label: "Robust" },
  { value: "fragile", label: "Fragile" },
  { value: "likely luck", label: "Likely luck" },
];

export const KIND_LABEL: Record<InstrumentKind, string> = { xstock: "Stocks", perp: "Perps", sol: "SOL" };
export const VERDICT_LABEL: Record<Verdict, string> = { robust: "Robust", fragile: "Fragile", "likely luck": "Likely luck" };

/** What each verdict means, in plain words, short enough to read at a glance. */
export const VERDICT_MEANING: Record<Verdict, string> = {
  robust: "Still strong after counting every version tried, and it won on data it never saw.",
  fragile: "Maybe something here, but too few trades to tell. Watch the live record.",
  "likely luck": "Trying this many versions gives a result like this by chance. Treat it as noise.",
};

/** The jargon, each in one plain line. */
export const PLAIN = {
  deflatedSharpe: "The record’s Sharpe after counting every version tried.",
  forward: "What it made live, since the day it was listed.",
  drawdown: "The worst fall from a high, as a share.",
  backtest: "The rules replayed on real past prices, with fees.",
  walkForward: "Tuned on the first 70% of history, then tested on the last 30%.",
  sealed: "You see every trade, not the rules. A hash keeps the rules from changing.",
  proof: "Each trade is hashed onto the last, and the latest hash is stamped on Solana.",
} as const;

/** The glass medallion each verdict wears beside its words (public/art/icons). */
export const VERDICT_ART: Record<Verdict, string> = {
  robust: "/art/icons/verdict-robust.png",
  fragile: "/art/icons/verdict-fragile.png",
  "likely luck": "/art/icons/verdict-luck.png",
};

export function isVerdict(v: unknown): v is Verdict {
  return v === "robust" || v === "fragile" || v === "likely luck";
}
export function isKind(v: unknown): v is InstrumentKind {
  return v === "xstock" || v === "perp" || v === "sol";
}
export function isSort(v: unknown): v is MarketSort {
  return SORTS.some((s) => s.value === v);
}

// ── Figures ──────────────────────────────────────────────────────────────────

function finite(n: number | null | undefined): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

/** A ratio such as a deflated Sharpe, to fixed decimals. A ratio is not money. */
export function ratio(n: number | null | undefined, digits = 2): string {
  return finite(n) ? n.toFixed(digits) : DASH;
}

/** `19.1%`, unsigned: a drawdown or a share, which has no direction. */
export function plainPct(n: number | null | undefined, digits = 1): string {
  return finite(n) ? `${Math.abs(n).toFixed(digits)}%` : DASH;
}

/** `+4.13%` / `-9.50%` / `0.00%`. */
export function returnPct(n: number | null | undefined, digits = 2): string {
  return pct(n, digits);
}

/** A fee in dollars: whole dollars without cents ("$5"), anything else with them ("$7.50"). */
export function dollars(n: number): string {
  return Number.isInteger(n) ? `$${n.toLocaleString("en-US")}` : usd(n);
}

export function priceLabel(p: StrategyPrice | null | undefined): string {
  if (!p) return "Not priced";
  if (p.kind === "monthly") return p.usdc === 0 ? "Free" : `${dollars(p.usdc)} a month`;
  return `${p.pctOfProfit}% of profit`;
}

export function priceShort(p: StrategyPrice | null | undefined): string {
  if (!p) return "Not priced";
  if (p.kind === "monthly") return p.usdc === 0 ? "Free" : `${dollars(p.usdc)}/mo`;
  return `${p.pctOfProfit}% of profit`;
}

/** How long the forward record has run. Under a day is said as such rather than as "0 days". */
export function daysLive(d: number): string {
  if (!Number.isFinite(d) || d <= 0) return "Not started";
  if (d < 1) return "Under a day live";
  const n = Math.floor(d);
  return `${n} day${n === 1 ? "" : "s"} live`;
}

/** `<1d`, `12d`: the short form for a table cell. */
export function daysShort(d: number): string {
  if (!Number.isFinite(d) || d <= 0) return DASH;
  if (d < 1) return "<1d";
  return `${Math.floor(d)}d`;
}

const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const DAY_TIME = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });

/** `Nov 18, 2026`, in UTC so every reader sees the same date. */
export function day(at: string | number | null | undefined): string {
  if (at == null) return DASH;
  const t = typeof at === "number" ? at : Date.parse(at);
  return Number.isFinite(t) ? DAY.format(t) : DASH;
}

/** `Nov 18, 07:34 UTC`. */
export function dayTime(at: string | number | null | undefined): string {
  if (at == null) return DASH;
  const t = typeof at === "number" ? at : Date.parse(at);
  return Number.isFinite(t) ? `${DAY_TIME.format(t)} UTC` : DASH;
}

/** The instrument a strategy trades, as the logo lookup names it: `SOL-PERP` is SOL's coin. */
export function instrumentSymbol(label: string, kind: InstrumentKind): string {
  return kind === "perp" ? label.replace(/-PERP$/i, "") : label;
}

/** The venue a strategy's orders go to, for its logo: perps on Phoenix, tokenised stocks from xStocks. */
export function instrumentVenue(kind: InstrumentKind): string | null {
  return kind === "perp" ? "phoenix" : kind === "xstock" ? "xstocks" : null;
}

/** `9eb183…919c`. */
export function shortHash(h: string | null | undefined, lead = 6, tail = 4): string {
  if (!h) return DASH;
  return h.length <= lead + tail + 1 ? h : `${h.slice(0, lead)}…${h.slice(-tail)}`;
}

/** The leverage a listing trades at: in its rules for the author, in its public `listed` signal for everyone else. */
export function leverageOf(s: { rules?: Rules; signals?: Signal[] }): number | undefined {
  if (s.rules) return s.rules.leverage;
  const listed = s.signals?.find((x) => x.kind === "listed");
  return typeof listed?.body.leverage === "number" ? listed.body.leverage : undefined;
}

/** `short 2×`, `long`: the side and, when over 1, the leverage. */
export function sideText(side: "long" | "short", leverage?: number): string {
  return `${side}${leverage && leverage > 1 ? ` ${leverage}×` : ""}`;
}

// ── Rules in words (mirrors `summarize()` in server/src/strategy-market/rules.ts) ──

const p4 = (n: number) => `${Number(n.toFixed(4))}%`;

export function conditionText(c: Condition): string {
  switch (c.type) {
    case "ma_cross":
      return `${c.fast}-bar ${c.ma.toUpperCase()} crosses ${c.direction} the ${c.slow}-bar`;
    case "price_vs_ma":
      return `Close ${c.relation} its ${c.period}-bar ${c.ma.toUpperCase()}`;
    case "rsi":
      return `RSI(${c.period}) ${c.op} ${c.value}`;
    case "pct_move":
      return c.op === "above" ? `Up at least ${p4(c.pct)} over ${c.bars} bars` : `Moved at most ${p4(c.pct)} over ${c.bars} bars`;
    case "breakout":
      return c.direction === "high" ? `Close breaks the ${c.bars}-bar high` : `Close breaks the ${c.bars}-bar low`;
    case "funding":
      return c.op === "positive"
        ? "Funding positive (longs pay)"
        : c.op === "negative"
          ? "Funding negative (shorts pay)"
          : `Funding ${c.op} ${p4(c.ratePct ?? 0)} an hour`;
  }
}

export function instrumentText(r: Rules): string {
  const i = r.instrument;
  const what = i.kind === "xstock" ? i.symbol : i.kind === "perp" ? `${i.market}-PERP on Phoenix` : "SOL";
  return `${what}, ${r.timeframe} bars`;
}

export type RuleGroup = "trades" | "when" | "size" | "exit";
export const RULE_GROUPS: readonly { key: RuleGroup; label: string }[] = [
  { key: "trades", label: "Trades" },
  { key: "when", label: "Enters when" },
  { key: "size", label: "Size" },
  { key: "exit", label: "Exits" },
];

/** The rules as chips, in the order a reader checks them. */
export function ruleChips(r: Rules): { group: RuleGroup; text: string }[] {
  const out: { group: RuleGroup; text: string }[] = [{ group: "trades", text: instrumentText(r) }];
  for (const c of r.entry.all) out.push({ group: "when", text: conditionText(c) });
  const verb = r.side === "long" ? "Long" : "Short";
  out.push({ group: "size", text: `${verb} ${r.sizePct}% of budget${r.leverage > 1 ? ` at ${r.leverage}x` : ""}` });
  if (r.exits.takeProfitPct !== undefined) out.push({ group: "exit", text: `Take profit ${p4(r.exits.takeProfitPct)}` });
  if (r.exits.stopPct !== undefined) out.push({ group: "exit", text: `Stop ${p4(r.exits.stopPct)}` });
  if (r.exits.trailingPct !== undefined) out.push({ group: "exit", text: `Trail ${p4(r.exits.trailingPct)}` });
  if (r.exits.timeStopBars !== undefined) out.push({ group: "exit", text: `Exit after ${r.exits.timeStopBars} bars` });
  return out;
}

function priceAt(n: number) {
  return n < 1 ? `$${n.toFixed(4)}` : usd(n);
}

/** What a signal in the record says, in a line. */
export function signalLine(kind: string, body: Record<string, unknown>): string {
  const num = (k: string) => (typeof body[k] === "number" ? (body[k] as number) : Number(body[k]));
  const priced = Number.isFinite(num("price")) && num("price") > 0;
  switch (kind) {
    case "listed":
      return body.sealed === false ? "Listed with open rules" : "Listed with sealed rules";
    case "entry":
      return `${body.side === "short" ? "Short" : "Buy"}${priced ? ` at ${priceAt(num("price"))}` : ""}`;
    case "exit": {
      const net = num("netPct");
      return `Closed${priced ? ` at ${priceAt(num("price"))}` : ""}${Number.isFinite(net) ? `, ${returnPct(net)} on margin` : ""}`;
    }
    case "unlisted":
      return "Unlisted";
    default:
      return kind;
  }
}

// ── The market: order, search, the podium and the receipts ───────────────────

/** The server's sort for a market sort; newest is ordered here, so it asks for any order. */
export function serverSort(s: MarketSort): ServerSort {
  return s === "newest" ? "days_live" : s;
}

/** The rows in the market's order: the server's, or newest-listed first. */
export function orderRows<T extends Pick<StrategyView, "id" | "firstListedAt">>(rows: readonly T[], sort: MarketSort): T[] {
  if (sort !== "newest") return [...rows];
  const t = (r: T) => (r.firstListedAt ? Date.parse(r.firstListedAt) : 0);
  return [...rows].sort((a, b) => t(b) - t(a) || a.id.localeCompare(b.id));
}

/** A typed search: every word must appear in the title, what it trades, the author's wallet or the description. */
export function searchRows<T extends Pick<StrategyView, "title" | "about" | "instrument" | "author" | "timeframe" | "side">>(rows: readonly T[], q: string): T[] {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...rows];
  return rows.filter((r) => {
    const hay = [r.title, r.about ?? "", r.instrument.label, KIND_LABEL[r.instrument.kind], r.author.wallet ?? "", r.timeframe, r.side].join(" ").toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** The figure a listing is ranked by, as the podium shows it: its words, and the number and format to roll it with. */
export function sortFigure(
  s: Pick<ListedStrategy, "luck" | "forward" | "subscribers" | "backtest" | "firstListedAt">,
  sort: MarketSort,
): { label: string; value: string; tone: "up" | "down" | "flat"; n?: number; fmt?: (n: number) => string } {
  switch (sort) {
    case "deflated_sharpe":
      return s.luck
        ? { label: "Skill score", value: ratio(s.luck.deflatedSharpe), tone: "flat", n: s.luck.deflatedSharpe, fmt: (n) => ratio(n) }
        : { label: "Skill score", value: DASH, tone: "flat" };
    case "forward_return":
      return {
        label: "Live return",
        value: returnPct(s.forward.returnPct),
        tone: s.forward.returnPct > 0 ? "up" : s.forward.returnPct < 0 ? "down" : "flat",
        n: s.forward.returnPct,
        fmt: (n) => returnPct(n),
      };
    case "drawdown":
      return { label: "Worst drawdown", value: plainPct(worstDrawdown(s)), tone: "flat", n: worstDrawdown(s), fmt: (n) => plainPct(n) };
    case "subscribers":
      return { label: "Subscribers", value: String(s.subscribers), tone: "flat", n: s.subscribers, fmt: (n) => String(Math.round(n)) };
    case "days_live":
    case "newest":
      return { label: "Listed", value: day(s.firstListedAt), tone: "flat" };
  }
}

/** The deeper of the live and the backtest drawdowns: what the server's drawdown sort ranks by. */
export function worstDrawdown(s: Pick<ListedStrategy, "forward" | "backtest">): number {
  return Math.max(s.forward.maxDrawdownPct, s.backtest?.metrics.maxDrawdownPct ?? 0);
}

/** What the receipts strip counts, over the listings the server returned. */
export function receipts(rows: readonly ListedStrategy[]) {
  const verdicts: Record<Verdict, number> = { robust: 0, fragile: 0, "likely luck": 0 };
  let unscored = 0;
  for (const r of rows) {
    if (r.luck) verdicts[r.luck.verdict] += 1;
    else unscored += 1;
  }
  return {
    listed: rows.length,
    closedTrades: rows.reduce((a, r) => a + r.forward.closedTrades, 0),
    signals: rows.reduce((a, r) => a + r.forward.signals, 0),
    live: rows.filter((r) => r.forward.daysLive > 0).length,
    longestLiveDays: rows.reduce((a, r) => Math.max(a, r.forward.daysLive), 0),
    subscribers: rows.reduce((a, r) => a + r.subscribers, 0),
    sealed: rows.filter((r) => r.sealed).length,
    committed: rows.filter((r) => !!r.commitment).length,
    verdicts,
    unscored,
    variantsTried: rows.reduce((a, r) => a + (r.luck?.variantsTried ?? 0), 0),
  };
}

// ── Proof ────────────────────────────────────────────────────────────────────

export type ProofState = NonNullable<Verification["anchorState"]> | "broken" | "unchecked" | "checking";

export const PROOF_LABEL: Record<ProofState, string> = {
  verified: "Verified on Solana",
  none: "Not anchored yet",
  unfindable: "Anchor not readable on this chain",
  mismatch: "Anchor mismatch",
  broken: "Record broken",
  unchecked: "Proof not checked",
  checking: "Checking on Solana",
};

/** What the proof strip says: exactly what the server judged the anchors to be, and a broken chain above all. */
export function proofState(v: Verification | undefined, failed: boolean): ProofState {
  if (!v) return failed ? "unchecked" : "checking";
  if (!v.chain.ok) return "broken";
  return v.anchorState ?? (v.ok ? "verified" : "mismatch");
}

/** An anchor's state in two words. */
export function anchorStatus(a: Pick<AnchorCheck, "ok" | "status" | "why">): { label: string; tone: "ok" | "bad" | "mute" } {
  if (a.ok || a.status === "match") return { label: "Matches", tone: "ok" };
  if (a.status === "mismatch") return { label: "Mismatch", tone: "bad" };
  if (a.status === "not_found") return { label: a.why === "pruned" ? "Pruned" : "Not found", tone: "mute" };
  if (a.status === "other_cluster") return { label: "Other cluster", tone: "mute" };
  if (a.status === "unreachable") return { label: "Unreachable", tone: "mute" };
  return { label: "Not matched", tone: "bad" };
}

/** A Solana explorer link for an anchor: the server's own when it sent one, else built from the cluster it names. */
export function explorerTx(a: Pick<AnchorCheck, "signature" | "cluster" | "explorerUrl">, localRpc = "http://127.0.0.1:8899"): string {
  if (a.explorerUrl) return a.explorerUrl;
  const sig = encodeURIComponent(a.signature);
  if (a.cluster === "solana-mainnet") return `https://explorer.solana.com/tx/${sig}`;
  if (a.cluster === "solana-devnet") return `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
  return `https://explorer.solana.com/tx/${sig}?cluster=custom&customUrl=${encodeURIComponent(localRpc)}`;
}

// ── Forms ────────────────────────────────────────────────────────────────────

/** A number typed into a field, or undefined when the field is empty or not a positive number. */
export function typedPositive(s: string): number | undefined {
  const t = s.replace(/[$,\s]/g, "");
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Keep only what an amount field can hold: digits and one point. */
export function amountInput(s: string): string {
  const t = s.replace(/[^0-9.]/g, "");
  const i = t.indexOf(".");
  return i < 0 ? t : `${t.slice(0, i + 1)}${t.slice(i + 1).replace(/\./g, "")}`;
}

export type SubscribeForm = { budget: string; perTrade: string; lossStop: string; maxLeverage?: number; mode: "ask" | "auto" };

/**
 * The subscribe body the phone sends (`src/strategyMarket/SubscribeSheet.tsx`), or the reason it cannot be sent yet.
 * Perps are signed in the subscriber's own wallet, so a perp subscription always asks first.
 */
export function subscribeBody(
  f: SubscribeForm,
  s: { kind: InstrumentKind; leverage?: number },
): { ok: true; body: { budgetUsdc: number; limits: Limits; autoExecute: boolean } } | { ok: false; reason: string } {
  const budgetUsdc = typedPositive(f.budget);
  if (!budgetUsdc) return { ok: false, reason: "Set a budget first" };
  if (budgetUsdc > 1_000_000) return { ok: false, reason: "A budget is at most $1,000,000" };
  const perTrade = typedPositive(f.perTrade);
  const lossStop = typedPositive(f.lossStop);
  if (f.perTrade.trim() && !perTrade) return { ok: false, reason: "Max per trade must be a positive amount" };
  if (f.lossStop.trim() && !lossStop) return { ok: false, reason: "Daily loss stop must be a positive amount" };
  if (perTrade && perTrade > budgetUsdc) return { ok: false, reason: "Max per trade is more than the budget" };
  const perp = s.kind === "perp";
  if (perp && f.maxLeverage && s.leverage && s.leverage > f.maxLeverage) {
    return { ok: false, reason: `It trades at ${s.leverage}x, over your ${f.maxLeverage}x cap` };
  }
  const limits: Limits = {
    ...(perTrade ? { maxUsdcPerTrade: perTrade } : {}),
    ...(lossStop ? { dailyLossStopUsdc: lossStop } : {}),
    ...(perp && f.maxLeverage ? { maxLeverage: f.maxLeverage } : {}),
  };
  return { ok: true, body: { budgetUsdc, limits, autoExecute: !perp && f.mode === "auto" } };
}

/** The price a lister typed, checked against the server's bounds, or why it is not one yet. */
export function listPrice(kind: StrategyPrice["kind"], text: string): { ok: true; price: StrategyPrice } | { ok: false; reason: string } {
  const t = text.trim();
  if (!t) return { ok: false, reason: "Set a price to list it" };
  if (kind === "monthly") {
    if (Number(t) === 0 && /^0*\.?0*$/.test(t)) return { ok: true, price: { kind: "monthly", usdc: 0 } };
    const n = typedPositive(t);
    if (n === undefined) return { ok: false, reason: "A monthly price is an amount in USDC" };
    if (n > 10_000) return { ok: false, reason: "A monthly price is at most $10,000" };
    return { ok: true, price: { kind: "monthly", usdc: Math.round(n * 100) / 100 } };
  }
  const n = typedPositive(t);
  if (n === undefined) return { ok: false, reason: "A share of profit is a percentage" };
  if (n > 50) return { ok: false, reason: "A share of profit is at most 50%" };
  return { ok: true, price: { kind: "performance", pctOfProfit: Math.round(n * 100) / 100 } };
}

/** A description the composer will take: 8 to 2,000 characters, as the server checks. */
export function composeCheck(text: string): { ok: true; prompt: string } | { ok: false; reason: string } {
  const t = text.trim();
  if (t.length < 8) return { ok: false, reason: "Describe it in at least a few words" };
  if (t.length > 2000) return { ok: false, reason: "Keep it under 2,000 characters" };
  return { ok: true, prompt: t };
}

/** Equity pairs as a percentage move from their first value, for the charts. */
export function asReturnSeries(equity: readonly [number, number][]): { at: number; value: number }[] {
  const first = equity[0]?.[1];
  if (!first) return [];
  return equity.filter(([, v]) => Number.isFinite(v)).map(([at, v]) => ({ at, value: ((v - first) / first) * 100 }));
}

// ── Compare ──────────────────────────────────────────────────────────────────

/** The ids a compare link names: up to three, each once, in order. */
export function compareIds(param: string | null | undefined): string[] {
  const out: string[] = [];
  for (const raw of (param ?? "").split(",")) {
    const id = raw.trim();
    if (id && /^[A-Za-z0-9_-]{1,40}$/.test(id) && !out.includes(id)) out.push(id);
    if (out.length === 3) break;
  }
  return out;
}

/** Which columns hold the best figure in a row: the highest or the lowest, ignoring missing ones; none when all tie. */
export function bestOf(values: readonly (number | null | undefined)[], better: "high" | "low"): number[] {
  const known = values.map((v, i) => [v, i] as const).filter((p): p is readonly [number, number] => typeof p[0] === "number" && Number.isFinite(p[0]));
  if (known.length < 2) return [];
  const target = better === "high" ? Math.max(...known.map(([v]) => v)) : Math.min(...known.map(([v]) => v));
  const best = known.filter(([v]) => v === target).map(([, i]) => i);
  return best.length === known.length ? [] : best;
}

// ── Marketplace fee ──────────────────────────────────────────────────────────

/** The fee percent a view or earnings answer carries, or null when the server sent none (or nonsense). */
export function marketFee(pct: number | null | undefined): number | null {
  return typeof pct === "number" && Number.isFinite(pct) && pct >= 0 && pct <= 100 ? pct : null;
}

/**
 * How one creator fee splits between the creator and the marketplace: the subscriber pays the creator's price, and the
 * marketplace keeps `pct` percent of it. Null for a free listing or when the server sent no fee.
 */
export function feeSplit(price: StrategyPrice | null | undefined, pct: number | null | undefined): { pct: number; marketplace: string; creator: string } | null {
  const fee = marketFee(pct);
  if (fee === null || !price) return null;
  if (price.kind === "monthly") {
    if (price.usdc <= 0) return null;
    const cut = Math.round(price.usdc * fee) / 100;
    return { pct: fee, marketplace: `${dollars(cut)} a month`, creator: `${dollars(Math.round((price.usdc - cut) * 100) / 100)} a month` };
  }
  if (price.pctOfProfit <= 0) return null;
  const cut = Number(((price.pctOfProfit * fee) / 100).toFixed(2));
  return { pct: fee, marketplace: `${cut}% of new profit`, creator: `${Number((price.pctOfProfit - cut).toFixed(2))}% of new profit` };
}

/** What a creator keeps of an amount after the marketplace fee, or the amount itself when no fee was sent. */
export function creatorNet(usdc: number, pct: number | null | undefined): number {
  const fee = marketFee(pct);
  return fee === null ? usdc : Math.round(usdc * (100 - fee) * 100) / 10_000;
}

// ── Play with it ─────────────────────────────────────────────────────────────

export type Period = "1M" | "3M" | "6M" | "All";
export const PERIODS: readonly { value: Period; label: string; days: number | null }[] = [
  { value: "1M", label: "1M", days: 30 },
  { value: "3M", label: "3M", days: 91 },
  { value: "6M", label: "6M", days: 182 },
  { value: "All", label: "All", days: null },
];

/**
 * The published equity curve over the last `days` of its range (all of it for null): its return, its worst fall from a
 * high and what an amount put in at the start would be worth at the end. Read from the backtest's own curve, nothing
 * re-simulated, so a sealed strategy can be played with too.
 */
export function periodOf(equity: readonly [number, number][], days: number | null, amount: number) {
  const clean = equity.filter(([at, v]) => Number.isFinite(at) && Number.isFinite(v) && v > 0);
  if (clean.length < 2) return null;
  const end = clean.at(-1)![0];
  const from = days === null ? clean[0]![0] : end - days * 86_400_000;
  const pts = clean.filter(([at]) => at >= from);
  if (pts.length < 2) return null;
  const first = pts[0]![1];
  const last = pts.at(-1)![1];
  let peak = first;
  let worst = 0;
  for (const [, v] of pts) {
    peak = Math.max(peak, v);
    worst = Math.max(worst, ((peak - v) / peak) * 100);
  }
  const returnPct = ((last - first) / first) * 100;
  return {
    from: pts[0]![0],
    to: pts.at(-1)![0],
    points: pts.length,
    returnPct,
    maxDrawdownPct: worst,
    endValue: Number.isFinite(amount) && amount > 0 ? amount * (last / first) : null,
    series: pts.map(([at, v]) => ({ at, value: ((v - first) / first) * 100 })),
  };
}

/** The rules a "Re-run" sends: the author's rules with the size, leverage and exits the person changed, within the server's bounds. */
export function variantRules(
  r: Rules,
  edit: { sizePct?: number; leverage?: number; stopPct?: number | null; takeProfitPct?: number | null },
): Rules {
  const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
  const exits = { ...r.exits };
  if (edit.stopPct !== undefined) {
    if (edit.stopPct === null) delete exits.stopPct;
    else exits.stopPct = clamp(edit.stopPct, 0.1, 95);
  }
  if (edit.takeProfitPct !== undefined) {
    if (edit.takeProfitPct === null) delete exits.takeProfitPct;
    else exits.takeProfitPct = clamp(edit.takeProfitPct, 0.1, 1000);
  }
  return {
    ...r,
    sizePct: edit.sizePct === undefined ? r.sizePct : clamp(Math.round(edit.sizePct), 1, 100),
    leverage: edit.leverage === undefined || r.instrument.kind !== "perp" ? r.leverage : clamp(Math.round(edit.leverage), 1, 100),
    exits,
  };
}
