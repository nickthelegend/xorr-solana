/**
 * The executor's response shapes, as the web app reads them.
 *
 * Copied from the Expo app's API types, trimmed to the fields this app shows: `src/memes/api.ts` (MemePool, TokenPage,
 * PreparedMeme), `src/shell/api.ts` (PerpMarket, PredictionMarket), `src/crew/api.ts` (crews), `src/data/beta.ts`
 * (BetaMe), `src/data/me.ts` (Fill), `src/data/types.ts` (Agent, Position, ActivityEvent), `src/data/system.ts`
 * (XStockRow, PortfolioHistory) and `src/trade/api.ts` (Prepared, Receipt). The server is the source of truth for each.
 */

export type MemePool = {
  pool: string;
  mint: string;
  name: string;
  symbol: string;
  dex?: string;
  priceUsd: number | null;
  marketCapUsd: number | null;
  fdvUsd?: number | null;
  liquidityUsd: number | null;
  imageUrl?: string | null;
  change24hPct?: number | null;
  volume24hUsd?: number | null;
  createdAt?: string | null;
  safety: { badge: string; score: number | null };
};

export type MemeFeed = { pools: MemePool[]; observedAt: string; stale?: boolean; source?: string };

export type TokenPage = {
  mint: string;
  unavailable?: string[];
  market: {
    pool: string | null;
    name: string;
    symbol: string;
    priceUsd: number | null;
    marketCapUsd: number | null;
    fdvUsd: number | null;
    liquidityUsd: number | null;
    observedAt: string;
  } | null;
  safety: {
    score: number;
    badge: string;
    incomplete: boolean;
    mintAuthority: string | null;
    freezeAuthority: string | null;
    top10AccountPct: number | null;
    holders: number | null;
    supplyRaw?: string;
    decimals?: number;
    lpStatus?: string;
    warning?: string;
  } | null;
};

export type XStockRow = {
  symbol: string;
  name: string;
  address: string;
  decimals: number;
  sector?: string | null;
  price: number | null;
  underlyingPrice?: number | null;
  change24hPct?: number | null;
  liquidityUsd?: number | null;
  underlyingAt?: string | null;
  feed?: string;
};

export type PerpRow = {
  market: string;
  name?: string;
  assetClass?: string | null;
  status?: string;
  markPrice: number | null;
  maxLeverage: number;
  funding?: { ratePercent?: number; eightHourRatePercent?: number; annualizedRatePercent?: number } | null;
  takerFeeRate?: number;
  observedAt?: string;
};

export type PerpsAll = { rows: { row: PerpRow; venues: string[] }[]; errors: { venue: string; error: string }[] };

export type PmammMarket = {
  market: string;
  name: string;
  yesCents: number;
  noCents: number;
  tradable: boolean;
  resolved: boolean;
  effectiveLiquidityUsdc: number;
};

export type JupiterMarket = {
  marketId: string;
  title?: string;
  question?: string;
  status?: string;
  tradable?: boolean;
  pricing?: { buyYesPriceUsd?: number | null; buyNoPriceUsd?: number | null };
};
export type JupiterEvent = { eventId: string; title?: string; markets?: JupiterMarket[] };

export type PredictVenue = {
  id: string;
  signing: string;
  compliance: { label: string; providers: string[]; text: string; source: string; terms: string };
};

export type Compliance = { venue: string; allowed: boolean; country: string | null; label: string; text: string };

export type BetaInviteCode = {
  code: string;
  display: string;
  uses: number;
  maxUses: number;
  left: number;
  expiresAt: string | null;
  revoked: boolean;
  joined: number;
};
export type BetaMe = {
  gate: boolean;
  member: boolean;
  joinedAt: string | null;
  invitesPerMember: number;
  codes: BetaInviteCode[];
  joinedFromMyCodes: number;
};

export type Wallet = { id: string; address: string; kind: string; cluster: string; chain?: string };
export type WalletBalance = {
  usd: number;
  cashUsd?: number;
  agentsUsd?: number;
  holdings?: { symbol: string; units: number; usd: number }[];
};

export type CrewRole = "owner" | "caller" | "member";
export type CrewMessageKind = "text" | "call" | "system";
export type CrewSummary = {
  id: string;
  handle: string;
  name: string;
  about: string;
  privacy: "public" | "invite";
  createdAt: string;
  memberCount: number;
  callCount: number;
  myRole: CrewRole | null;
  lastMessage: { text: string | null; kind: CrewMessageKind; createdAt: string; author: string } | null;
};
export type CrewMember = { userId: string; wallet: string; walletShort: string; role: CrewRole; joinedAt: string };
export type CrewDetail = { crew: CrewSummary; members: CrewMember[]; myRole: CrewRole | null; inviteCode: string | null };
export type CrewCall = {
  kind: "perps" | "stocks" | "memes" | "predict";
  market: string;
  venue: string;
  side: "long" | "short" | "buy" | "sell" | "yes" | "no";
  leverage?: number;
  sizeUsd?: number;
  entryPrice: number | null;
  tp?: number;
  sl?: number;
  note?: string;
};
export type CrewMessage = {
  id: number;
  kind: CrewMessageKind;
  text: string | null;
  call: CrewCall | null;
  author: { userId: string; wallet: string; walletShort: string; role: CrewRole | null };
  createdAt: string;
  copyCount: number;
  copiedByMe: boolean;
  replyTo?: { id: number; walletShort: string; kind: CrewMessageKind | null; text: string; call: CrewCall | null } | null;
};
export type CrewMessages = { messages: CrewMessage[]; myRole: CrewRole | null; pinned?: CrewMessage | null };

export type Agent = {
  id: string;
  personaId?: string;
  name: string;
  role: string;
  metric: string;
  pnl30d: number;
  win: number;
  trades: number;
  hired?: boolean;
  custom?: boolean;
  c1: string;
  c2: string;
};
export type LeaderboardRow = Pick<Agent, "id" | "name" | "role" | "metric" | "pnl30d" | "win" | "trades" | "c1" | "c2">;

export type StrategyRun = {
  id: string;
  strategyId: string;
  kind: string;
  label: string;
  symbol: string;
  status: "pending" | "filled" | "failed" | "blocked" | "skipped";
  usd: number | null;
  units: number | null;
  price: number | null;
  signature: string | null;
  error: string | null;
  at: string;
  side?: "buy" | "sell" | null;
  venue?: string | null;
};

export type Mention = { symbol: string; kind: "stocks" | "perps" | "memes"; market: string; venue: string; image?: string | null };
export type BotReply =
  | { text: string; model: string; source: "model"; mentions: Mention[] }
  | { text: null; source: "none"; reason?: string; detail?: string };

export type Position = {
  id: string;
  symbol: string;
  side: "long" | "short";
  leverage: number;
  entry: number;
  mark: number;
  notional: number;
  unrealised: number;
  unrealisedPct: number;
  units: number;
  feed: "live" | "unavailable";
};

export type Fill = {
  signature: string;
  kind: "stocks" | "memes" | "perps" | "predict";
  market: string;
  venue: string;
  side: string;
  amount: string;
  amountUnit: string;
  leverage: number | null;
  units: number | null;
  price: number | null;
  priceUnit: "USD" | "SOL" | null;
  notional: number | null;
  notionalUnit: "USD" | "SOL" | null;
  landedAt: string;
  solscan: string;
};

export type ActivityEvent = {
  id: string;
  at?: number;
  t: string;
  agent: string;
  action: string;
  detail: string;
  amount: string;
  kind: "trade" | "risk" | "block" | "yield";
  signature?: string;
};

export type Realised = {
  total: number;
  bySymbol: { symbol: string; realised: number; unitsSold: number; basisKnown?: boolean }[];
};

export type PortfolioHistory = {
  range: string;
  chain: string;
  everyMinutes?: number;
  points: { at: number; totalUsd: number; reason: string }[];
};

export type Fee = { display: string; amount?: string | null; mint?: string | null };
export type Prepared = {
  tradeId: string;
  transaction: string;
  signing?: "external" | "message" | "cosigned";
  messageToSign?: string;
  expiresAt?: number;
  signWith: string;
  venue: string;
  fee: Fee;
  quote?: { outAmount?: string; inAmount?: string; minimumOutRaw?: string; venueFees?: string; fee?: number } | null;
  priorityFeeLamports: number;
  tipLamports: number;
};
export type Receipt = { signature: string; timeToLandedMs: number; fee: Fee; transport: string };

export type MemePresets = { buySol: string[]; sellPercent: number[]; editable: boolean; signing: string; chain: string };

export type CatchupEntry = { action: string; detail: string; kind: string; at: string; signature: string | null };
export type Catchup = { since: string | null; isFirstVisit: boolean; counts: Record<string, number>; entries: CatchupEntry[] };

export type WatchItem = { kind: "stocks" | "memes" | "perps"; market: string; venue: string; name: string };

export type XorrMarket = {
  market: string;
  name: string;
  cluster: "devnet" | "mainnet-beta";
  symbol: string;
  strike: string;
  endTs: number;
  yesCents: number;
  noCents: number;
  tradable: boolean;
  resolved: boolean;
  effectiveLiquidityUsdc: number;
};
