/** The executor routes this app reads and writes, typed. Every one is an existing server route. */
import { api } from "./api";
import type { PerpCompare } from "./perps";
import type * as T from "./types";

const enc = encodeURIComponent;

export const xorr = {
  // Markets
  memeFeed: (kind: "trending" | "new", page = 1) =>
    api.get<T.MemeFeed>(`/memes/feed?kind=${kind}${page > 1 ? `&page=${page}` : ""}`),
  memeToken: (mint: string) => api.get<T.TokenPage>(`/memes/tokens/${enc(mint)}`),
  memeChart: (pool: string) => api.get<{ candles: number[][] }>(`/memes/pools/${enc(pool)}/chart`),
  memePresets: () => api.get<T.MemePresets>("/memes/presets"),
  xstocks: () => api.get<{ rows: T.XStockRow[] }>("/market/xstocks"),
  perps: () => api.get<T.PerpsAll>("/perps/markets"),
  perpBook: (venue: string, market: string) =>
    api.get<T.PerpBook>(`/perps/${enc(venue)}/book?market=${enc(market)}`),
  perpVenues: () =>
    api.get<{ venues: { id: string; label: string; signing: string; gated: boolean }[] }>("/perps/venues"),
  memeBalance: (mint: string) =>
    api.get<{ balanceRaw: string; decimals: number }>(`/memes/tokens/${enc(mint)}/balance`),
  ohlc: (symbol: string, days: number) =>
    api.get<{ rows: [number, number, number, number, number][] }>(`/market/ohlc?symbol=${enc(symbol)}&days=${days}`),
  sparklines: (symbols: string[]) =>
    api.get<Record<string, number[]>>(`/market/sparklines?symbols=${symbols.map(enc).join(",")}`),
  memeSparks: (pools: string[], window: "h1" | "h6" | "h24") =>
    api.get<T.MemeSparks>(`/memes/sparklines?pools=${pools.map(enc).join(",")}&window=${window}`),
  memeInfo: (mint: string) => api.get<T.TokenInfo>(`/memes/tokens/${enc(mint)}/info`),
  memeHolders: (mint: string) => api.get<T.TopHolders>(`/memes/tokens/${enc(mint)}/holders`),
  memeTrades: (pool: string) => api.get<T.PoolTrades>(`/memes/pools/${enc(pool)}/trades`),
  marketWindows: (symbols: string[]) => api.get<T.MarketWindows>(`/market/windows?symbols=${symbols.map(enc).join(",")}`),
  price: (symbol: string) => api.get<{ symbol: string; price: number | null; source: string }>(`/price/${enc(symbol)}`),

  // Predict
  predictMarkets: (limit = 40) =>
    api.get<{ data: import("./predict").VenueMarket[]; venues: import("./predict").VenueStatus[] }>(`/predict/markets?limit=${limit}`),
  /** A Triad market's chance over time, read from the venue's own fills (up to 8 markets). */
  predictHistory: (markets: string[], window: "1d" | "1w" | "1m" | "all") =>
    api.get<{
      window: string;
      series: Record<string, { marks: [number, number][]; complete: boolean; refreshedAt: string }>;
      pending: string[];
      source: string;
    }>(`/predict/triad/history?markets=${markets.map(enc).join(",")}&window=${window}`),
  triadMarket: (market: string) =>
    api.get<{
      market: string;
      address?: string;
      event?: string | null;
      eventTitle?: string | null;
      category?: string | null;
      startTs?: number;
      outcomes?: { market: string; title: string; yesCents: number | null; noCents: number | null; tradable: boolean; volumeUsd: number; image: string | null }[];
      question: string;
      yesLabel?: string;
      noLabel?: string;
      yesCents: number | null;
      noCents: number | null;
      volumeUsdc?: string;
      yesLiquidityUsdc?: string;
      noLiquidityUsdc?: string;
      feeBps?: number;
      endTs?: number;
      resolved: boolean;
      tradable: boolean;
    }>(`/predict/triad/markets/${enc(market)}`),
  worldMarket: (market: string) =>
    api.get<{ market: string; title: string; collateral?: string; lockedCash?: string; pricing?: string; yesCents: number | null; noCents: number | null }>(
      `/predict/world/markets/${enc(market)}`,
    ),
  predictVenues: () => api.get<{ venues: T.PredictVenue[] }>("/predict/venues"),
  pmammMarkets: () => api.get<{ markets: T.PmammMarket[] }>("/predict/pmamm/markets"),
  /** Jupiter events for a category; the eligibility header says the person accepted the venue's terms on this device. */
  jupiterEvents: (category: string, accepted: boolean) =>
    api.get<{ data: T.JupiterEvent[] }>(
      `/predict/jupiter/events?category=${enc(category)}&start=0&end=20`,
      accepted ? { "x-xorr-prediction-eligibility": "accepted" } : undefined,
    ),
  jupiterMarket: (market: string) =>
    api.get<T.JupiterMarket & { status: string }>(`/predict/jupiter/markets/${enc(market)}`),
  ours: () =>
    api.get<{ markets: T.XorrMarket[]; mainnetCreation?: string; oracleNotice?: string }>(
      "/predict/ours?cluster=devnet&includeClosed=true",
    ),
  pmammMarket: (market: string, devnet = false) => api.get<T.PmammMarket>(devnet ? `/predict/ours/market/${enc(market)}` : `/predict/pmamm/markets/${enc(market)}`),
  compliance: (venue: string, accepted: boolean) =>
    api.get<T.Compliance>(
      `/predict/${enc(venue)}/compliance`,
      accepted ? { "x-xorr-prediction-eligibility": "accepted" } : undefined,
    ),

  // Account
  wallet: () => api.get<T.Wallet | null>("/wallet"),
  wallets: () => api.get<T.AccountWallet[]>("/wallets"),
  connectWallet: (address: string) => api.post<T.Wallet>("/wallet/connect", { address }),
  balance: () => api.get<T.WalletBalance>("/wallet/balance"),
  betaMe: () => api.get<T.BetaMe>("/beta/me"),
  /** Your profile: the name, handle and mascot avatar you picked (server/src/routes/profiles.ts). */
  profile: () =>
    api.get<{ wallet: string | null; displayName: string | null; handle: string | null; bio: string | null; avatar?: string | null }>("/profile"),
  redeem: (code: string) => api.post<{ member: true; joined: boolean; joinedAt: string }>("/beta/redeem", { code }),
  checklist: () =>
    api.get<{ hasWallet: boolean; trades: number; copies: number; crews: number; devices: number; alerts: number }>("/me/checklist"),
  catchup: () => api.get<T.Catchup>("/catchup"),
  /** Direct-message threads with the unread total across them (server/src/routes/social.ts). */
  inboxSummary: () => api.get<{ threads: unknown[]; unread: number }>("/social/dm"),
  /** Follow requests waiting on you. */
  followRequests: () => api.get<{ requests: unknown[] }>("/social/requests"),
  watchlist: () => api.get<{ items: T.WatchItem[] }>("/watchlist/items"),
  saveWatchlist: (items: T.WatchItem[]) => api.put<{ items: T.WatchItem[] }>("/watchlist/items", { items }),

  // Portfolio
  positions: () => api.get<T.Position[]>("/positions"),
  fills: () => api.get<{ fills: T.Fill[] }>("/trade/fills"),
  realised: () => api.get<T.Realised>("/pnl/realised"),
  history: (range: "1D" | "1W" | "1M" | "ALL") => api.get<T.PortfolioHistory>(`/portfolio/history?range=${range}`),
  activity: () => api.get<T.ActivityEvent[]>("/activity"),

  // Trade (prepare, the person signs, send)
  prepare: (order: Record<string, unknown>, eligibilityAccepted = false) =>
    api.post<T.Prepared>(
      "/trade/prepare",
      order,
      eligibilityAccepted ? { "x-xorr-prediction-eligibility": "accepted" } : undefined,
    ),
  send: (tradeId: string, transaction: string, accepted = false) => api.post<T.Receipt>("/trade/send", { tradeId, transaction },
    accepted ? { "x-xorr-prediction-eligibility": "accepted" } : undefined),
  sendCosigned: (tradeId: string, transaction: string) =>
    api.post<Partial<T.Receipt> & { signature?: string; status?: string; message?: string }>("/trade/cosigned/send", { tradeId, transaction }),
  sendMessage: (tradeId: string, signature: string) =>
    api.post<{ status: string; venue: string; clientOrderId: string; orderId?: string | null; message: string }>(
      "/trade/message/send",
      { tradeId, signature },
    ),
  /** Perps routing across every venue, with this wallet's onboarding on each (`server/src/venues/perps/README.md`). */
  perpQuote: (q: { market: string; side: "long" | "short"; usd: string; leverage: number; owner: string }) =>
    api.get<PerpCompare>(
      `/perps/quote?market=${enc(q.market)}&side=${q.side}&usd=${enc(q.usd)}&leverage=${q.leverage}&owner=${enc(q.owner)}`,
    ),
  /** An onboarding step's own build route, exactly as the step names it. */
  onboardingBuild: (path: string, body: Record<string, unknown>) => {
    if (!path.startsWith("/perps/")) throw new Error("Unexpected onboarding route.");
    return api.post<T.Prepared>(path, body);
  },

  // Crews
  crews: (scope: "mine" | "discover") => api.get<{ crews: T.CrewSummary[] }>(`/crews?scope=${scope}`),
  crew: (id: string) => api.get<T.CrewDetail>(`/crews/${enc(id)}`),
  createCrew: (body: { handle: string; name: string; about?: string; privacy: "public" | "invite" }) =>
    api.post<T.CrewDetail>("/crews", body),
  joinCrew: (id: string) => api.post<T.CrewDetail>(`/crews/${enc(id)}/join`, {}),
  redeemCrew: (code: string) => api.post<T.CrewDetail>("/crews/redeem", { code }),
  messages: (id: string, after?: number, wait?: number) =>
    api.get<T.CrewMessages>(
      `/crews/${enc(id)}/messages?limit=50${after ? `&after=${after}` : ""}${after && wait ? `&wait=${wait}` : ""}`,
    ),
  crewSay: (id: string, text: string, replyTo?: number) =>
    api.post<{ message: T.CrewMessage }>(`/crews/${enc(id)}/messages`, replyTo ? { text, replyTo } : { text }),
  crewCall: (id: string, call: T.CrewCall, text?: string) =>
    api.post<{ message: T.CrewMessage }>(`/crews/${enc(id)}/messages`, text ? { call, text } : { call }),
  pin: (id: string, messageId: number | null) =>
    api.post<{ pinnedMessageId: number | null }>(`/crews/${enc(id)}/pin`, { messageId }),

  // Agents
  agents: () => api.get<T.Agent[]>("/agents"),
  hire: (personaId: string) => api.post<T.Agent>("/agents", { personaId }),
  fire: (id: string) => api.del<T.Agent>(`/agents/${enc(id)}`),
  leaderboard: () => api.get<T.LeaderboardRow[]>("/agents/leaderboard"),
  agentSparks: () => api.get<T.AgentSparks>("/agents/sparklines"),
  agentHistory: (agent: string, range: "1D" | "1W" | "1M" | "ALL") =>
    api.get<T.AgentHistory>(`/agents/history/${enc(agent)}?range=${range}`),
  runs: (limit = 100) => api.get<T.StrategyRun[]>(`/runs?limit=${limit}`),
  botSay: (body: {
    persona: "momentum-scout" | "earnings-desk" | "yield-keeper" | "drawdown-guard";
    situation: string;
    history: { role: "user" | "agent"; text: string }[];
  }) => api.post<T.BotReply>("/bot/say", { ...body, tone: "dry" }),
};
