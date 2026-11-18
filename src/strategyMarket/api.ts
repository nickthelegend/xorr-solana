/**
 * The Strategy Market, as the app reads it (2026-11-18).
 *
 * Shapes are the executor's own (`server/src/strategy-market/routes.ts` and `store.ts#view`), typed here so the screens
 * read them without guessing. Nothing is smoothed: a strategy with no backtest arrives with `backtest: null`, sealed rules
 * arrive absent, and the screens say so rather than drawing a zero.
 */
import { api } from '@/data/api';

export type InstrumentKind = 'xstock' | 'perp' | 'sol';
export type Verdict = 'robust' | 'fragile' | 'likely luck';
export type Timeframe = '1h' | '4h' | '1d';
export type MarketSort = 'forward_return' | 'deflated_sharpe' | 'days_live' | 'subscribers' | 'drawdown';

export type StrategyPrice = { kind: 'monthly'; usdc: number } | { kind: 'performance'; pctOfProfit: number };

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
  | { type: 'ma_cross'; ma: 'sma' | 'ema'; fast: number; slow: number; direction: 'above' | 'below' }
  | { type: 'price_vs_ma'; ma: 'sma' | 'ema'; period: number; relation: 'above' | 'below' }
  | { type: 'rsi'; period: number; op: 'above' | 'below'; value: number }
  | { type: 'pct_move'; bars: number; op: 'above' | 'below'; pct: number }
  | { type: 'breakout'; bars: number; direction: 'high' | 'low' }
  | { type: 'funding'; op: 'positive' | 'negative' | 'above' | 'below'; ratePct?: number };

export type Rules = {
  version: 1;
  instrument: { kind: 'xstock'; symbol: string } | { kind: 'perp'; market: string; venue: 'phoenix' } | { kind: 'sol' };
  timeframe: Timeframe;
  entry: { all: Condition[] };
  side: 'long' | 'short';
  sizePct: number;
  leverage: number;
  exits: { takeProfitPct?: number; stopPct?: number; trailingPct?: number; timeStopBars?: number };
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
  walkForward: {
    splitAt: number;
    inSample: Metrics;
    outOfSample: Metrics;
    outOfSampleAsWritten: Metrics;
    variantsSwept: number;
    chosenIsAsWritten: boolean;
  };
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

export type Signal = { seq: number; kind: 'listed' | 'entry' | 'exit' | 'unlisted' | string; at: string; body: Record<string, unknown>; hash: string };

export type StrategyView = {
  id: string;
  title: string;
  about: string | null;
  instrument: { kind: InstrumentKind; label: string };
  timeframe: Timeframe;
  side: 'long' | 'short';
  status: 'draft' | 'listed' | 'unlisted';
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
};

/** The list route carries the backtest's figures only; the detail route has the whole report. */
export type ListedStrategy = StrategyView & { backtest: Pick<BacktestReport, 'metrics' | 'range' | 'source'> | null };
export type StrategyDetail = StrategyView & { backtest: BacktestReport | null; signals: Signal[] };

export type AnchorCheck = {
  seq: number;
  signature: string;
  cluster: string;
  slot: number | null;
  blockTime: string | null;
  ok: boolean;
  detail: string;
  recordedAt: string;
};

export type Verification = {
  strategyId: string;
  ok: boolean;
  /** What the anchors say, as the server judges them: none written yet, read back and matching, unreadable, or wrong. */
  anchorState?: 'none' | 'verified' | 'unfindable' | 'mismatch';
  verdict: string;
  chain: { ok: boolean; length: number; head?: string; brokenAt?: number; reason?: string };
  rulesCommitment: string | null;
  anchors: AnchorCheck[];
  method: { genesis: string; hash: string; anchor: string };
};

export type Limits = {
  maxUsdcPerTrade?: number;
  maxLeverage?: number;
  kinds?: InstrumentKind[];
  dailyLossStopUsdc?: number;
};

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
  status: 'active' | 'cancelled';
  paperPnlUsdc: number;
  startedAt: string;
  cancelledAt: string | null;
  cancelReason: string | null;
};

export type Delivery = {
  seq: number;
  outcome: 'proposed' | 'executed' | 'ticket' | 'noted' | 'refused' | string;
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

export type Earnings = {
  asCreator: {
    accruedUsdc: number;
    settledUsdc: number;
    byStrategy: { strategyId: string; title: string; kind: string; accruedUsdc: number; settledUsdc: number; subscribers: number }[];
  };
  asSubscriber: {
    owedUsdc: number;
    fees: { id: string; strategyId: string; title: string; kind: string; period: string; usdc: number; status: string; at: string }[];
  };
  settlement: string;
};

export type SignalCriteria = { minDeflatedSharpe: number; maxDrawdown: number; kinds: InstrumentKind[]; minDaysLive: number };

export type SignalBudgetInput = {
  enabled: boolean;
  monthlyUsdc: number;
  perStrategyUsdc: number;
  maxSubscriptions: number;
  autoExecute: boolean;
  criteria: SignalCriteria;
  limits: Limits;
};

export type SignalBudget = SignalBudgetInput & {
  agentId: string;
  lastSweptAt: string | null;
  subscriptions: Subscription[];
};

export type ComposeResult = {
  strategy: StrategyView;
  rules: Rules;
  title: string;
  summary: string;
  model: string;
  executed: false;
};

export type BacktestResult = { strategy: StrategyView; backtest: BacktestReport & { luck: Luck }; luck: Luck; executed: false };

const enc = encodeURIComponent;

export const strategyMarket = {
  list: (q: { sort?: MarketSort; kind?: InstrumentKind; verdict?: Verdict } = {}) => {
    const p = new URLSearchParams();
    if (q.sort) p.set('sort', q.sort);
    if (q.kind) p.set('kind', q.kind);
    if (q.verdict) p.set('verdict', q.verdict);
    const qs = p.toString();
    return api.get<{ total: number; sort: MarketSort; strategies: ListedStrategy[] }>(`/market/strategies${qs ? `?${qs}` : ''}`);
  },
  get: (id: string) => api.get<StrategyDetail>(`/market/strategies/${enc(id)}`),
  verify: (id: string) => api.get<Verification>(`/market/strategies/${enc(id)}/verify`),
  compose: (prompt: string) => api.post<ComposeResult>('/strategies/compose', { prompt }),
  backtest: (strategyId: string) => api.post<BacktestResult>('/strategies/backtest', { strategyId }),
  publish: (id: string, body: { price: StrategyPrice; sealed: boolean; title?: string; about?: string }) =>
    api.post<{ strategy: StrategyView }>(`/strategies/${enc(id)}/list`, body),
  subscribe: (id: string, body: { budgetUsdc: number; limits: Limits; autoExecute: boolean; agentId?: string }) =>
    api.post<{ subscription: Subscription }>(`/market/strategies/${enc(id)}/subscribe`, body),
  unsubscribe: (id: string, agentId?: string | null) =>
    api.del<{ ok: true; subscription: Subscription }>(`/market/strategies/${enc(id)}/subscribe${agentId ? `?agentId=${enc(agentId)}` : ''}`),
  mine: () => api.get<{ strategies: StrategyView[] }>('/me/market-strategies'),
  subscriptions: (status: 'active' | 'cancelled' | 'all' = 'active') =>
    api.get<{ subscriptions: MySubscription[] }>(`/me/subscriptions?status=${status}`),
  earnings: () => api.get<Earnings>('/me/strategy-earnings'),
  signalBudget: (agentId: string) => api.get<SignalBudget>(`/agents/${enc(agentId)}/signal-budget`),
  setSignalBudget: (agentId: string, body: SignalBudgetInput) =>
    api.put<{ agentId: string; budget: SignalBudgetInput; swept: unknown }>(`/agents/${enc(agentId)}/signal-budget`, body),
};
