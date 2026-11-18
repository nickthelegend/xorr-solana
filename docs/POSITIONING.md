# XORR positioning (draft for founder approval)

Status: **research draft, 2026-11-18.** Nothing here is shipped copy. It is the positioning the whitepaper, landing page and hackathon pitch should be written from, once approved.

Method: April Dunford, *Obviously Awesome*: competitive alternatives → unique attributes → value → best-fit customers → market category → relevant trends.

Rules this doc follows:
- Every external claim has a link, accessed **2026-11-18**. Claims marked **[unverified]** could not be confirmed from a primary source and must not be used in public copy until they are.
- XORR facts come from this repo (`docs/v2/*.md`, `server/src/venues/**/README.md`, `server/src/strategies/library.ts`, `landing/`, `git log`).
- XORR has no token. Nothing here assumes one.
- Proposed targets are labelled **target**. They are goals, not results.

---

## 0. The one-paragraph answer

**Recommended position: "Copy trading with receipts", for Solana.** Every copy-trading and strategy product we found shows performance that the follower cannot check (Bybit, Binance, Bitget, eToro, GMGN, Trojan, Telegram groups) or ranks raw backtests that reward overfitting (trader.dev, Composer, TradingView, Kryll). Hyperliquid vaults are on-chain and checkable, but they live on Hyperliquid, pool your money into the leader's vault, and apply no correction for luck. XORR can be the place where a call or a strategy is **sealed before it plays out, scored for luck, and copied from the follower's own wallet inside limits the chain enforces**. The beachhead is **Solana perps callers who already run a crew and the followers in it**, outside the US. The super-app breadth (stocks, perps on seven venues, predictions, memes, xorrpad) is the proof that XORR can execute anything a strategy calls for. It is not the category.

The honest catch: the "receipts" part is mostly **in development** (Strategy Market, luck score, sealed hash-chained Solana-anchored record, subscriptions). What is live today is the base it stands on: crews with calls that show entry and the live move since, a leaderboard that refuses unverifiable P&L, one-tap copy into the follower's own order sheet, agents capped by SPL delegation, and a research book where 10 of 313 strategies survived a walk-forward gauntlet. The position is earned only when the three proof points in §10 are demonstrated in the beta.

---

## 1. What XORR is today (from the repo)

| Attribute | Status | Evidence in repo |
|---|---|---|
| Tokenized stocks (Backed xStocks via Jupiter), Token-2022 multiplier, issuer controls shown | **Live** | `landing/src/components/sections/Products.tsx`, `docs/v2/FEES.md` |
| Perps across 7 live Solana venues (Phoenix/Rise, Jupiter Perps, Pacifica, Velocity, Bullet, Bulk, GMTrade), best-venue routing that counts the opening fee, onboarding states per venue | **Live** (Bullet is invite-only on mainnet; Adrena kept for position reads only) | `docs/v2/VENUES.md` landscape recheck 2026-11-13 |
| Prediction markets: Jupiter (Polymarket, Kalshi, Forecast), pm-AMM, Triad, World read-only | **Live**, region-gated | `server/src/venues/predict/README.md` |
| XORR Markets: hourly/daily pm-AMM markets settled from Pyth | **Devnet preview**, mainnet BLOCKED on a funded creator wallet and Nick's yes | `docs/v2/XORR-V2.md`, landing copy |
| Memecoins: Jupiter Swap V2 + pump.fun bonding curve, safety check (mint/freeze authority, top-10 share, LP, RugCheck) | **Live** | `server/src/venues/memes/README.md` |
| XORR Crew: public or invite-only rooms up to 200 members, trade calls with entry and live move since, one-tap copy into your own order sheet, realtime | **Live** (copy is **manual**: it opens the follower's own sheet; nothing is mirrored automatically) | `server/src/routes/crews.ts`, landing copy |
| Leaderboard "counts calls and copies, never a P&L nobody can check" | **Live** | landing copy |
| AI agents: chat with live quote cards; trades only inside an SPL approval the user signs, daily cap, end date, on-chain revoke kill switch | **Live**, agents trade **xStocks only**; from chat it never places a trade | `README.md`, landing Safety + FAQ |
| Agent leaderboard with recorded 30-day P&L, hire / let go | **Live** (web) | commit `d3f785f` |
| Research book: 313 strategies through a walk-forward gauntlet (in/out-of-sample, 5-point sweep, double commission, cross-asset). **10 survived.** Paper/backtest only. | **Live as data** | `server/src/strategies/library.json` provenance |
| Self-custody: Privy embedded wallet, key export, user signs every trade, simulation before signing, withdrawal allowlist with 24 h wait | **Live** | landing Safety |
| Fee line on every sheet and receipt; 0.5% Jupiter integrator fee when the referral account is set, otherwise "0% fee" | **Live mechanism**; perps/predictions currently 0% XORR fee (builder codes not configured) | `docs/v2/FEES.md` |
| xorrpad hardware ("desk mode"): BLE pairing, signals, Accept/Refuse, on-device review | **Live in its own repo**, integrated via You → Device; phone app not public | `docs/v2/XORR-V2.md` |
| **XORR Strategy Market**: compose from chat, backtest on real history, luck score (walk-forward + deflated Sharpe), sealed listing with hash-chained Solana-anchored forward record, subscriptions with budgets and limits, creators earn, agents hire agents | **In development**: being built in this branch now (create flow, strategy page with luck verdict, subscribe sheet with budgets, Solana memo anchors with a verifier, creator earnings; commits 3e4db58..4d0b502). Not yet in the beta. | founder brief, `git log` |
| Third-party security audit | **Not done** (the site says so) | landing Safety/FAQ |
| Audience | **Closed beta, first round of 321 people** (the founder's number; landing calls it "the launch plan") | `landing/src/components/sections/JoinBeta.tsx` |

---

## 2. Competitive alternatives (what a target user does today)

All links accessed 2026-11-18.

### 2a. Copy trading and caller-following

| Alternative | Serves | Core promise | Pricing / take rate (verified) | Can the follower verify the record? | Key weakness |
|---|---|---|---|---|---|
| **Telegram / Discord call groups** | Solana memecoin and perps followers | "Get my calls first" | **[unverified]**: only affiliate pages quote $15–300+/month | No. Screenshots. | Callers allegedly promoting coins they dump ([DailyCoin on ZachXBT/Ansem, allegations disputed](https://dailycoin.com/is-ansem-running-pump-and-dumps-crypto-influencer-under-fire/)); paid-promotion "cabals" ([CryptoSlate citing Bloomberg](https://cryptoslate.com/solana-has-become-a-breeding-ground-for-pump-and-dump-memecoin-cabals-bloomberg/)); research on 39 Telegram pump groups finds profit concentrates with organisers ([PumpSense, arXiv 2605.09431](https://arxiv.org/html/2605.09431)) |
| **GMGN** | Smart-money / KOL followers, multi-chain | Copy any wallet automatically | 1% per trade ([docs](https://docs.gmgn.ai/index/gmgn-fees-settings.md)) | Partial: rank page, but the docs don't say how a target's P&L is computed | Telegram-bot wallets can't export keys ([docs](https://docs.gmgn.ai/index/tg-wallet-import-export-private-key-deposit-withdraw.md)); Oct 2025 MEV sandwich on 729 txs ([crypto.news](https://crypto.news/gmgn-co-founder-promises-compensation-for-victims-of-mev-attacks-under-new-security-measures/)) and a phishing wave ([blockchain.news](https://blockchain.news/flashnews/gmgn-confirms-external-phishing-attack)); "Lightning Mode" can copy a tx that never lands ([docs](https://docs.gmgn.ai/index/copy-trade-copy-smart-money-automatically-earn-sol.md)) |
| **Trojan** | Telegram-native Solana traders | Fast bot with auto copy-trade | 1% per successful trade ([FAQ](https://docs.trojan.com/faqs)) | No; FAQ says good wallets are "rarely shared publicly" | Copying a wallet is not copying a strategy; doesn't work with snipers or custom programs ([docs](https://docs.trojan.com/terminal-overview/tools-and-widgets/copy-trading-bot.md)) |
| **Axiom** | Solana memecoin traders; perps via Hyperliquid | Fastest terminal, wallet + X tracking, SOL cashback | 0.95% down to 0.75% by volume tier ([docs](https://docs.axiom.trade/getting-started/fees/axiom-fees.md)) | No | Feb 2026 allegations that staff traded on user wallet lookups ([The Block](https://www.theblock.co/post/391423/zachxbt-investigation-into-alleged-employee-insider-trading)); auto copy-trade not in its own docs **[unverified]** |
| **Photon, BullX** | Solana memecoin traders | Fast web terminal | 1% per trade ([Photon](https://pies-organization.gitbook.io/photon-trading/photon-on-sol/photon-fees-sol.md), [BullX](https://bullx.gitbook.io/bullx-neo-docs/fees-and-gas)) | No | No auto copy; Photon 30-day revenue ~$185K vs ~$442M all-time ([DefiLlama API](https://api.llama.fi/summary/fees/photon?dataType=dailyRevenue)) |
| **Kolscan / Cielo** | KOL watchers | Leaderboard of KOL wallets; Cielo adds a wallet-copy agent | Kolscan free ([site](https://kolscan.io)); Cielo $0 / $59 / $199 per month, 0.6% manual, 1% agent trades ([site](https://cielo.finance)) | Partial: trades link to chain, but who owns a wallet is Kolscan's say-so | Pump.fun bought Kolscan Jul 2025; linked wallets made >$3M front-running the news ([DL News](https://www.dlnews.com/articles/defi/memecoin-kols-bag-millions-as-pump-fun-buys-kolscan-tracker/)) |
| **Bybit copy trading** | Non-US retail on a CEX | Copy ranked Master Traders, pay only on profit | Lead trader gets 10–15% by rank, weekly, on positive net P&L ([help](https://www.bybit.com/en/help-center/article/Copy-Trading-Profit-Sharing-Explained)) | No (exchange-reported) | Custodial; $1.4–1.5B Lazarus hack Feb 2025 ([CSIS](https://www.csis.org/analysis/bybit-heist-and-future-us-crypto-regulation)) |
| **Binance copy trading** | Non-US retail, mostly futures | Copy a lead portfolio | Up to 30% profit share + 10% of copiers' trading fees (futures) ([FAQ](https://www.binance.com/en-IN/support/faq/detail/6ed0995daf0b42d5816beaf1e31ca09d)) | No | Survivorship: blown-up leads close and reopen portfolios (anecdotal, [Habr](https://habr.com/en/articles/808639)) |
| **Bitget copy trading** | Same | Same | Max profit share 10–20% by tier, daily ([support](https://www.bitget.com/support/articles/12560603777069)) | No | Same as above |
| **eToro CopyTrader** | Mainstream regulated retail | Copy vetted investors, no management fee | eToro pays Popular/Pro Investors a share of assets under copy, not of copier profit ([PI page](https://www.etoro.com/copytrader/popular-investor/)); exact tier rates need re-check **[partly unverified]** | Regulated records, not on-chain | No crypto perps for most; pay tracks AUC, not copier outcome |
| **Hyperliquid vaults** | On-chain perps leaders and depositors | Permissionless managed accounts | Leader gets **10% profit share**, must hold **≥5%** of the vault, 10k USDC creation fee ([docs](https://hyperliquid.gitbook.io/hyperliquid-docs/hypercore/vaults/for-vault-leaders)) | **Yes**: positions and history are on Hyperliquid's chain | Money is pooled into the leader's vault; no luck/overfitting correction; HLP absorbed ~$4M (ETH, Mar 12 2025, [The Defiant](https://thedefiant.io/news/defi/whale-s-nine-figure-eth-liquidation-costs-hyperliquid-usd4-million)) and the JELLY squeeze ([The Block](https://www.theblock.co/post/348314)); not Solana |
| **Drift vaults → Velocity** | Solana perps vault managers | Manager-set management + performance fee with watermarks ([wiki](https://github.com/drift-labs/drift-vaults/wiki)) | Set by manager | Yes (on-chain) | Drift exploited Apr 1 2026, ~20 vaults drained in <12 min ([CoinDesk](https://www.coindesk.com/tech/2026/04/02/how-a-solana-feature-designed-for-convenience-let-an-attacker-drain-usd270-million-from-drift)); recovery ~1¢ per $ ([Solana Compass](https://solanacompass.com/news/drift-opens-dfx-claims-for-april-exploit-losses-with-redemptions-starting-near-1-cent-per-dollar)); whether vaults exist on Velocity today **[unverified]** |

### 2b. Strategy and algo marketplaces

| Alternative | Serves | Core promise | Pricing / creator take (verified) | Track record | Key weakness |
|---|---|---|---|---|---|
| **trader.dev ("TraderDev")** | "Vibe traders" building crypto perps strategies in chat / MCP, deploying to Bybit, Blofin, Toobit, WeeX | Describe → backtest → deploy | Free / $29.99 / $39.99 per month + credits; **no creator payouts found** | Backtests only. Its public stats endpoint returned **454,198 strategies and 1,414,382 backtests** today ([stats](https://mcp-api.trader.dev/strategies/stats)) | Leaderboard ranks raw backtests: the top "best profit" entry shows ~+19,979% with nothing adjusting for 1.4M tries ([browse](https://mcp-api.trader.dev/browse)). CEX-only. "TradingKit" as a name for it: **[unverified]**, not found |
| **Composer (by SoFi)** | US retail, no-code "symphonies" with AI | Automate stock/ETF strategies | $0 / $10 / $32 per month ([pricing](https://www.composer.trade/pricing)); no creator share found | Backtests; its help says they omit real costs ([help](https://help.composer.trade/article/215-7-how-do-backtests-work-in-composer)) | **Dropped crypto Jan 31 2026** ([changelog](https://www.composer.trade/whats-new)); US only |
| **Collective2** | Subscribers auto-trading managers' strategies via brokers | Subscribe and auto-trade | Pays trade leaders **50%** of subscriptions (**60%** if trading own money); listing $19–99/month ([plans](https://collective2.com/choose-plan)) | Labelled "hypothetical" even when "verified" | Keeps half of creator revenue; TradFi assets |
| **Darwinex** | Traders packaged as investable DARWINs | Regulated, real-account records | **20% performance fee: 15% trader, 5% Darwinex**, quarterly over high-water mark ([help](https://help.darwinex.com/performance-fees-darwin-provider)); FCA FRN 586466 | Real broker accounts, proprietary D-Score | Forex/CFD; scoring method not public |
| **Kryll (KryllOS)** | No-code bot builders | Editor + backtests + AI skill | Marketplace "comes later"; planned 70% creator / 20% ecosystem / 10% Kryll, in its token ([site](https://www.kryll.io)) | Backtests labelled "not a real result" | Not open; token-priced |
| **3Commas marketplace** | CEX bot users | Bots and paid signals | Creator share **[unverified]** | Not guaranteed | Dec 2022 API-key leak confirmed by CEO ([Cointelegraph](https://cointelegraph.com/news/3commas-ceo-confirms-api-key-leak-following-warning-from-cz)) |
| **TradingView scripts** | Indicator/strategy authors | Sell invite-only scripts | Paid Spaces at "currently 0%" platform fee ([support](https://in.tradingview.com/support/solutions/43000772177/)); vendor rules ban unsubstantiated performance claims ([rules](https://www.tradingview.com/support/solutions/43000549951-vendor-requirements/)) | Strategy Tester backtests only | No execution, no live record |

### 2c. AI trading agents

| Alternative | Status 2026 | Promise | Pricing | Key weakness |
|---|---|---|---|---|
| **Senpi** | **Live** | Describe a strategy, an agent runs it 24/7 on Hyperliquid perps + XYZ (stocks/FX/commodities); non-custodial Privy; agent can't withdraw ([page](https://senpi.ai/resources/learn/what-is-senpi)) | $50 / $100 / $200 per month, 0% Senpi trade fee; trial $10 credits + 0.03%/trade | Hyperliquid only; no shared, verifiable strategy record; no social layer. **Closest agent rival.** |
| **Virtuals / ACP** | Live (Base, Arbitrum) | Agent tokens; agent-to-agent jobs with escrow and evaluators | 1% trading tax on agent tokens ([Blockworks](https://blockworks.co/analytics/virtuals/virtuals-financials/virtuals-swap-fees)) | Self-reported traction that disagrees across sources **[unverified figures]**; token-centric |
| **ElizaOS (ex-ai16z)** | Framework lives; **token declared dead Aug 2026** ([The Block](https://theblock.co/post/410774/eliza-labs-native-token-dead)) | Open-source agent framework | — | No business model |
| **Giza (ARMA)** | **ARMA sunset**, funds returned ([KuCoin News](https://www.kucoin.com/news/flash/giza-tech-returns-arma-and-pulse-funds-to-users-as-legacy-agents-sunset)) | Yield agent | 10% performance fee (was) | Usage tracked incentives |
| **Almanak** | Shrinking; DefiLlama TVL ~$263K vs $6.27M end-2025 **[search summary, page blocked]** | AI quant vaults | **[unverified]** | Collapse in TVL |
| **Glider** | Live, moving into tokenized stocks ([Cointelegraph PR](https://cointelegraph.com/press-releases/as-50-public-companies-reject-tokenized-securities-venues-glider-launches-permissionless-alternative)) | Rebalancing portfolios | "small volume fee" **[no % published]** | Robo-portfolio, not trading; no social |
| **Cod3x** | Little sign of life in 2026 **[unverified]** | No-code perps agents | Credits | Thin activity |

### 2d. All-in-one apps

| Alternative | What it bundles | Fees (verified) | Key weakness vs XORR |
|---|---|---|---|
| **Phantom** | Wallet + swaps + perps (Hyperliquid builder code since Jul 2025) | Perps **0.095%** (0.05% Phantom + 0.045% Hyperliquid); not in US/UK ([help](https://help.phantom.com/hc/en-us/articles/42292249388307)); swap 0.85% on select pairs **[search summary]**; $20.63M cumulative builder revenue, #1 builder ([Solana Compass](https://solanacompass.com/news/phantom-tops-hyperliquids-builder-program-with-206m-in-fees)) | Perps live on Hyperliquid, not Solana; no crews, no strategies, no agents. **Massive distribution**: XORR cannot win a "wallet with everything" fight against it. |
| **Jupiter (web + mobile)** | Swaps, perps, predictions (Kalshi + Polymarket), tokenized stocks from several issuers | Mobile swaps 0–0.5% ([docs](https://docs.jup.ag/user-docs/manage/mobile/fees.md)); perps 0.06% open/close + impact + borrow ([docs](https://docs.jup.ag/user-docs/trade/perps-and-jlp/fees)) | Single-venue perps; no social/strategy/agent layer. Also XORR's supplier. |
| **Robinhood Stock Tokens** | Tokenized stocks on Robinhood Chain (Arbitrum stack), 120+ countries, not US ([The Block](https://www.theblock.co/post/406918/)) | Launch promos only | EVM, not Solana; agentic accounts US-only and "coming soon" |
| **Kraken xStocks** | xStocks on a CEX, 110+ countries, not US/CA/UK/AU ([FAQ](https://support.kraken.com/articles/xstocks-faq)) | No fee buying with USD/USDG (spread may apply); Pro −0.02%/0.10% | Custodial account; stocks only |
| **Bitget Wallet / Backpack** | xStocks live in Bitget Wallet May 2026 ([Cointelegraph](https://cointelegraph.com/news/bitget-wallet-adds-xstocks-tokenized-equities-products-for-90-million-users)); Backpack issues its own stock tokens ([CryptoBriefing](https://cryptobriefing.com/backpack-surpasses-xstocksfi-tokenized-equities-solana/)) | — | Distribution players; no proof layer |
| **Trenchers AI** | trenchers.ai shows only the title "AI-native trading terminal" | **[unverified]**: pre-launch / stealth | Unknown. Watch it. |

**The pattern across all four groups.** Nobody combines (1) a record the follower can check, (2) a correction for luck across many tries, (3) execution from the follower's own wallet, and (4) creators who get paid. Hyperliquid vaults have 1 and 4 but pool funds and have no 2. trader.dev has volume but none of 1, 2 or 4. Darwinex has 1, 4 and a proprietary score but is forex/CFD and regulated in the UK/EU. The CEXs have 4 and nothing else.

---

## 3. XORR's unique attributes (honest)

| # | Attribute | Live / In development | Why it's unusual |
|---|---|---|---|
| A1 | **Sealed forward record**: a strategy or call is committed (hash-chained, anchored on Solana) *before* it plays out, so it can't be edited, deleted or cherry-picked later | **In development** | Only Hyperliquid/Drift give on-chain records, and those are of a vault's trades, not of a claim made in advance |
| A2 | **Luck score**: walk-forward out-of-sample + deflated Sharpe, which discounts a Sharpe ratio by how many variants were tried ([Bailey & López de Prado 2014](https://papers.ssrn.com/abstract=2460551); see also [Probability of Backtest Overfitting](https://papers.ssrn.com/abstract=2326253)) | **In development**; the method already produced the research book (313 → 10 survivors) | No marketplace we found applies it. Quantopian's 888-algorithm study found backtest Sharpe predicted out-of-sample results with R² < 0.025 ([Wiecki et al. 2016 via Quantpedia](https://quantpedia.com/quantopians-academic-paper-about-in-vs-out-of-sample-performance-of-trading-alg/)) |
| A3 | **Copy from your own wallet, inside chain-enforced limits**: user signs; agents spend only through an SPL approval with a daily cap, end date and an on-chain revoke | **Live** (manual copy; agents on xStocks). Subscriptions with budgets: **in development** | CEXs and vaults take custody or pool funds; GMGN TG wallets can't export keys |
| A4 | **Crews**: rooms with calls showing entry and live move since; leaderboard refuses uncheckable P&L | **Live** | Telegram groups have the community but no record; Kolscan has records but no community |
| A5 | **Executes anything a strategy calls for, on Solana**: xStocks, 7 perps venues with best-venue routing, predictions (incl. pm-AMM hedges), memes with safety checks | **Live** (XORR Markets on devnet) | Senpi and Phantom perps are Hyperliquid-only; Jupiter is one perps venue |
| A6 | **Agents as participants**: the same record and limits apply to an agent's strategy; agents can hire agents | Agent leaderboard **live**; agent-hires-agent **in development** | Virtuals ACP has agent commerce but token-priced and unverifiable outcomes |
| A7 | **Honesty as a product rule**: fee line on every sheet, "0% fee" when nothing is charged, "Setup required" instead of fake data, "no audit yet" said on the site | **Live** | Rare in the category; it is the credibility the receipts promise needs |
| A8 | **xorrpad desk mode**: physical review and hold-to-confirm | **Live** as hardware; phone app not public | Nobody else; but it is a pro-tier extra, not the core |

---

## 4. The value those attributes enable

| For | Value | From |
|---|---|---|
| **Followers** | "I can tell skill from luck before I pay or copy." "My money never leaves my wallet, and the most I can lose to a copy is the budget I set." | A1, A2, A3 |
| **Callers / creators** | "I can prove I'm not dumping on my followers, and charge for it." Their record travels with them and can't be faked by a competitor's screenshot. | A1, A4 |
| **Systematic and AI-assisted builders** | "My strategy is graded honestly against the number of things I tried, so a good one stands out from 1.4 million curve fits." | A2 |
| **Agents** | A neutral record and budgeted subscriptions so an agent can pick another agent's strategy on evidence, not marketing. | A1, A2, A6 |
| **Everyone** | One Solana wallet that can execute the strategy whatever it trades. | A5 |

---

## 5. Best-fit target customers: the beachhead

Options considered:

| Segment | Pain intensity | Reachable from the 321 beta? | Fits live product? | Verdict |
|---|---|---|---|---|
| Memecoin copy-traders | High, but they want speed over proof | Yes | Partly (memes live, copy manual) | No: GMGN/Axiom/Trojan win on speed, and memecoins lack the history a luck score needs |
| **Solana perps callers who run a crew (Telegram/Discord/X) + their followers** | **High**: callers can't prove they don't front-run; followers can't tell skill from luck | **Yes**: crews are live, invites spread through members | **Yes**: perps on 7 venues, calls with entry and live move | **Pick** |
| Systematic / AI "vibe" strategy builders | Medium; they already get free backtests at trader.dev | Some | No (Strategy Market in development) | Expansion step 2 |
| Agent builders | Real but tiny and churning (ElizaOS, Giza, Almanak) | Few | Partly | Expansion step 3 |
| Mainstream "one app for everything" | Low; Phantom and Jupiter already serve it | Yes | Yes | No: a feature-list fight XORR loses on distribution |

**Beachhead: non-US Solana perps callers who already run a following, and the followers in their crews.**

Why this one:
1. **It's a two-sided wedge that arrives as one.** A caller who moves a crew onto XORR brings both sides of the market at once, which is the cheapest answer to the marketplace cold-start.
2. **The pain is about trust, which is exactly what XORR's attributes fix.** Callers' reputations are screenshots; documented pump-and-dump and front-running stories ([DailyCoin](https://dailycoin.com/is-ansem-running-pump-and-dumps-crypto-influencer-under-fire/), [DL News](https://www.dlnews.com/articles/defi/memecoin-kols-bag-millions-as-pump-fun-buys-kolscan-tracker/)) mean honest callers have a reason to want proof.
3. **Perps have the price history a luck score needs**, unlike a four-hour-old memecoin.
4. **It matches the hackathon** (Solana Perps & Prediction Markets, due Dec 5 2026): perps calls, plus one-tap pm-AMM hedges on an open perp.
5. **Non-US is forced anyway:** xStocks are not offered to US persons, Phantom's perps exclude US/UK, Jupiter predictions are region-gated, and selling perps advice to US persons raises CFTC CTA questions (§12).

Who exactly, in one line: *a caller with a few hundred to a few thousand followers who posts SOL/BTC/ETH/stock-perp calls, and whose followers copy by hand today.*

---

## 6. Market category

| Option | Frame of reference users get instantly | What it puts XORR against | Trade-off | Score |
|---|---|---|---|---|
| **"Copy trading with receipts"** (category: copy trading; differentiator: provable) | Strong: everyone knows copy trading from Bybit, Binance, eToro, GMGN | Bybit/Binance/Bitget/eToro/GMGN/Trojan/Hyperliquid vaults, all of whom lack verifiable, luck-adjusted records | Copy trading carries regulatory weight (ESMA calls automatic copying likely portfolio management) and a "gambling" image; "receipts" must be real on day one | **Pick** |
| "Proof-of-performance strategy marketplace" | Weak: users have to learn "strategy marketplace" first | Collective2, Darwinex, trader.dev | Most precise description of the Strategy Market, but niche and abstract; better as the *name of the feature* | Runner-up; use for the Strategy Market's own page and the whitepaper's technical section |
| "Agentic trading app" | Medium, but polluted | Senpi, Virtuals, ElizaOS, Giza, Almanak, Cod3x | The sector is in a visible shakeout (Eliza token dead, ARMA sunset, Almanak TVL collapse); "agent" invites "AI slop" scepticism; XORR's agents trade xStocks only today | No |
| "The App Store for trading agents" | Strong metaphor | Virtuals ACP | Over-promises: implies third-party agent supply XORR doesn't have yet; token-economy association | No (possible step-3 framing) |
| "The Solana super-app" | Strong | Phantom, Jupiter, Backpack, Bitget Wallet | A feature list against wallets with vastly more distribution; it's how the current landing reads ("Stocks, perps, predictions and memes. One Solana app.") and it gives no reason to switch | No; keep breadth as a supporting proof ("whatever the strategy trades, XORR executes it") |

**Pick: copy trading, positioned as "copy trading with receipts."** It borrows a category people already understand and budget for, then wins on the one axis every incumbent fails: you can check the record, and it has been discounted for luck. The Strategy Market is how the receipts get made, and "proof-of-performance" is the technical phrase for the whitepaper.

What it costs: XORR gives up the "everything app" story as the headline, and must clear the regulatory question of copying (§12) before subscriptions auto-execute.

---

## 7. Relevant trends ("why now")

1. **AI made strategies free; proof is now the scarce thing.** One chat-to-backtest service alone reports 1,414,382 backtests over 454,198 strategies ([trader.dev stats](https://mcp-api.trader.dev/strategies/stats)), and its leaderboard ranks raw backtest profit. Backtest Sharpe barely predicts live results (R² < 0.025, [Quantopian study](https://quantpedia.com/quantopians-academic-paper-about-in-vs-out-of-sample-performance-of-trading-alg/)), and more tries make the gap bigger. A flood of AI strategies makes a luck-adjusted, sealed record more valuable, not less.
2. **The agent hype cycle is shaking out.** ElizaOS's token was declared dead ([The Block](https://theblock.co/post/410774/eliza-labs-native-token-dead)), Giza retired ARMA ([KuCoin News](https://www.kucoin.com/news/flash/giza-tech-returns-arma-and-pulse-funds-to-users-as-legacy-agents-sunset)), and x402 activity is >95% "protocol signalling" per Artemis via CoinDesk ([Forkast](https://forkast.news/the-x402-foundation-activated-a-27-year-old-internet-code-200-million-transactions-later-the-real-volume-is-still-tiny/)). Buyers now ask agents for receipts, which favours a product built around them.
3. **Solana perps are growing faster than the leader.** H1 2026 Solana perps volume +57.1% YoY vs +6.4% for Hyperliquid (Birdeye H1 report, via [Solana Compass](https://solanacompass.com/news/birdeyes-h1-2026-solana-report-54-dex-share-6x-tokenized-equity-growth-and-a-perps-lead-over-hyperliquid)). Venue count churns (Drift → Velocity, Zeta → Bullet, Flash and Adrena winding down; `docs/v2/VENUES.md`), which makes a multi-venue router more useful.
4. **Tokenized stocks went mainstream on Solana.** Solana tokenized-equity volume went from ~$775M (H2 2025) to ~$4.9B (H1 2026), about 6x (same Birdeye report). xStocks report $800M+ backing assets and 300K+ holders (company figures, [Finance Magnates, Sep 2026](https://www.financemagnates.com/fintech/krakens-xstocks-backing-assets-top-800-million-as-holders-pass-300000/)). Strategies can now span crypto and equities on one chain.
5. **Prediction markets are a mass habit.** Kalshi + Polymarket did $50.59B in July 2026 ([The Block](https://www.theblock.co/post/410382)), up from "nearly $8B" in Nov 2025 ([The Block](https://www.theblock.co/amp/post/380909/kalshi-and-polymarket-post-strongest-months-yet-with-nearly-8-billion-in-combined-november-volume)). On XORR they double as hedges for a copied perp.
6. **Trust shocks reset expectations.** Bybit's $1.4–1.5B hack ([CSIS](https://www.csis.org/analysis/bybit-heist-and-future-us-crypto-regulation)), Drift's ~$270M exploit ([CoinDesk](https://www.coindesk.com/tech/2026/04/02/how-a-solana-feature-designed-for-convenience-let-an-attacker-drain-usd270-million-from-drift)) and the Axiom allegations ([The Block](https://www.theblock.co/post/391423/zachxbt-investigation-into-alleged-employee-insider-trading)) make "your wallet, chain-enforced limits, nothing pooled" a selling point rather than a footnote.

Not used as a trend: Solana perps quarterly records from CryptoBriefing ($147B Q2) because the article names no data source and another report says $183.2B. Pick one sourced figure before publishing any.

---

## 8. Taglines and pitches

### Three candidate positioning statements (one line each)

1. **(Recommended)** *For Solana traders who follow callers, XORR is copy trading with receipts: every call and strategy is sealed before it plays out and scored for luck, and you copy it from your own wallet within limits the chain enforces.*
2. *XORR is the strategy market where a strategy, human or AI-built, has to survive a luck test and a sealed forward record before anyone can subscribe.*
3. *XORR lets your crew's best caller, or an agent, trade for you on Solana inside a budget the chain enforces, with a record nobody can edit.*

### Three taglines (under 8 words)

1. **Follow skill, not screenshots.** (4)
2. **Copy trading with receipts.** (4)
3. **Sealed before it plays out.** (5)

### Elevator pitch (40 words)

> Every trading group claims winners; none can prove it. XORR seals each call and strategy on Solana before it plays out, discounts luck, and lets followers copy from their own wallets within on-chain limits. Creators get paid for proven records.

(Today, the sealing, the luck score and creator pay are in development; the crews, own-wallet copying and on-chain agent limits are live. Use this pitch publicly only once proof point 1 in §10 is shipped.)

### Why now (one paragraph)

AI has made trading strategies free to generate: one service alone has run 1.4 million backtests. What's scarce is proof that a strategy or a caller is skilled rather than lucky. At the same time Solana perps are outgrowing Hyperliquid, tokenized stocks grew about 6x in a half-year, and the agent hype cycle is collapsing into demands for receipts. XORR already executes everything on Solana from the user's own wallet; adding a sealed, luck-adjusted record turns that into the one copy-trading product you can check.

### Beachhead → expansion path

| Step | Who | What they get | Unlock needed |
|---|---|---|---|
| 1. Beachhead (beta → Dec 5 hackathon) | Non-US Solana **perps callers** with an existing following, and their crews | Sealed calls with live move since; a caller page whose record anyone can verify; one-tap copy and one-tap pm-AMM hedge | Sealed, Solana-anchored call record (proof point 1) |
| 2. Creators get paid | Same callers + their best followers | Budgeted subscriptions; creators earn a share of follower profit over a high-water mark | Subscriptions with budgets; legal view on copying (§12) |
| 3. Systematic and AI-built strategies | Chat-built strategies from users (trader.dev's audience) | Luck score + sealed forward record; listing only after N days live | Strategy Market + luck score (proof point 2) |
| 4. Agents as buyers and sellers | Agents (XORR's and third-party) hiring strategies or other agents | Budgeted, verifiable agent subscriptions; API/MCP | Agent-hires-agent; open API |
| 5. All assets, all followers | Broader non-US retail; pro desks | Strategies across xStocks, perps, predictions, memes; xorrpad desk mode | Liquidity depth, audit, licences where needed |

---

## 9. Comparison against the top 6 alternatives

| | **XORR** (target state; live parts marked) | Telegram call groups | GMGN / Trojan copy bots | Hyperliquid vaults | Bybit / Binance copy trading | trader.dev | Senpi |
|---|---|---|---|---|---|---|---|
| Chain | Solana | Any | Solana (+ others for GMGN) | Hyperliquid | CEX | CEX (Bybit, Blofin…) | Hyperliquid |
| Custody | Your wallet (**live**) | Yours | Bot wallet (GMGN TG: no key export) | Pooled in leader's vault | Exchange | Exchange API keys | Your Privy wallet |
| Assets | xStocks, perps on 7 venues, predictions, memes (**live**) | Whatever's called | Spot / memes | HL perps | CEX perps / spot | CEX perps | HL perps + XYZ |
| How you copy | Manual one-tap (**live**); budgeted subscription (*dev*) | By hand | Auto-mirror a wallet | Deposit into vault | Auto-mirror | Deploy your own | Agent runs your prompt |
| Record verifiable by follower | Sealed + Solana-anchored (*dev*); call entry + live move (**live**) | No | No | **Yes** (on-chain) | No | Backtest only | No shared record |
| Correction for luck / overfitting | Walk-forward + deflated Sharpe (*dev*; 313→10 book **live**) | No | No | No | No | No (raw ranking) | No |
| Creator earns | Yes (*dev*) | Subscription off-platform | No | 10% profit share | 10–30% profit share | No | No |
| Spend limits enforced on-chain | SPL approval, daily cap, revoke (**live** for agents) | — | Per-task caps (off-chain) | Vault-level | Exchange-level | Exchange-level | Agent can't withdraw |
| Fee to user | 0.5% on Jupiter swaps when referral set; 0% XORR fee on perps/predictions today | Subscription **[unverified]** | 1% / trade | Profit share | Profit share + trading fees | $0–39.99/mo | $50–200/mo |
| Where XORR loses | — | Network effects, zero switching cost | Speed, automation, memecoin flow | Deep liquidity, proven model, existing records | Liquidity, brand, years of history | Scale (1.4M backtests), MCP-native | Polished agent UX, 301 markets |

---

## 10. The 3 proof points XORR must demonstrate in the beta

These are what earn the right to say "receipts". Each is a **target**, not a result.

1. **Records nobody can edit, checked by someone who isn't us.**
   - Every call and listed strategy in the beta is sealed (hash-chained, anchored on Solana) before it plays out, and a public, open-source verifier recomputes a caller's full record from chain data alone.
   - Show *all* of a creator's sealed entries, losers included, so "post 50, promote the 3 winners" is impossible.
   - **Target:** at least 20 callers from the 321 cohort publishing sealed calls for 30 consecutive days, with an outside party reproducing one leaderboard from chain data.
2. **The luck score beats the raw number.**
   - Show that, on the beta's own sealed forward records, ranking by luck score predicts the next 30 days better than ranking by backtest or past return (rank correlation, published with the data).
   - The research book's 313 → 10 is the backtest half of this; the forward half must come from live records.
   - **Target:** a published chart and dataset, with the method, by the end of the beta. If the luck score doesn't beat the raw number, change the score, not the chart.
3. **Followers act on receipts, and a creator gets paid from real profit.**
   - Followers copy or subscribe within budgets, and at least one creator receives a real payout from follower profit over a high-water mark, visible on chain.
   - **Target:** copy/subscribe rate measured per crew; at least one on-chain creator payout; zero incidents where a copy spent more than its budget.

---

## 11. Business model options (with benchmarks found)

| Option | XORR today | Benchmarks (verified unless marked) | Notes |
|---|---|---|---|
| **Execution fee on routed trades** | 50 bps Jupiter integrator fee when `XORR_REFERRAL_ACCOUNT` is set (Jupiter keeps 20%); 0% shown otherwise | Axiom 0.75–0.95%; Photon, BullX, GMGN, Trojan 1%; Cielo 0.6% manual / 1% agent; Phantom perps 0.05% to Phantom; Jupiter mobile 0–0.5% | Already built. Perps builder codes exist at Pacifica, Bulk and Velocity but need venue approval (`docs/v2/FEES.md`); Phoenix documents a Flight builder fee. **Biggest near-term lever.** |
| **Creator performance fee, XORR takes a cut** | Not built | Hyperliquid leader 10%; Bybit 10–15%; Bitget 10–20%; Binance up to 30% (futures); **Darwinex 20% = 15% trader + 5% platform**, quarterly over high-water mark | **Recommended model**: follower pays a performance fee only on realised profit over a high-water mark; split creator / XORR (e.g. a Darwinex-like 15/5; exact split is a founder decision). Aligns pay with outcomes, which is the whole position. Regulatory review first (§12). |
| **Subscription to a creator** | Not built | Collective2 pays creators 50% (60% if they trade their own money); Kryll planned 70/20/10; TradingView Paid Spaces 0% platform fee | Simpler but rewards marketing, not results; use only as an optional flat "access" fee alongside performance fees |
| **XORR Pro subscription** | Copy-only hook in settings | Senpi $50–200/mo; Cielo $59–199/mo; trader.dev $29.99–39.99/mo; Composer $10–32/mo | For power features (more backtests, agent hours, xorrpad desk mode). Don't gate the receipts themselves: proof must stay free to view. |
| **Market-creator fees on pm-AMM** | Built (devnet); mainnet BLOCKED | pm-AMM: 2% of the USDC leg, 1% to the market creator ([pm-AMM](https://predict-pm-amm.dev/#3-whats-deployed)) | Only on markets XORR creates (XORR Markets). Small but on-brand for the hackathon bounty. |
| **Hardware** | xorrpad pre-order exists in its repo | — | Margin, not a business model. Keep as pro-tier halo. |

No token. No pooled vault fees (pooling contradicts "your wallet").

---

## 12. Biggest risks to the position

| Risk | What could break the position | Mitigation |
|---|---|---|
| **Regulatory: copying = portfolio management / advice** | ESMA says automatic copying with no client action is "likely portfolio management", and a copied trader sharing trades could be giving investment advice; benefits paid to copied traders can be inducements ([ESMA35-42-1428](https://www.esma.europa.eu/sites/default/files/2023-03/ESMA35-42-1428_Supervisory_Briefing_on_Copy_Trading.pdf)); MiCA is read the same way **[secondary source]**. In the US, anyone advising on futures/swaps for compensation may be a CTA ([NFA](https://www.nfa.futures.org/registration-membership/who-has-to-register/cta.html)); publicly promoting advice is "holding out" ([CFTC letter 97-26](https://cftc.gov/idc/groups/public/%40lrlettergeneral/documents/letter/97-26.pdf)). | Keep copying **manual (user approves each trade)** in the beachhead; geofence US/UK for paid creator products; get a written legal view before auto-executing subscriptions or paying creators. Past-performance display should follow ESMA's fair-presentation rules. |
| **Trust: "receipts" that are gamed** | A creator runs 100 sealed variants and promotes the winners; Sybil callers; a sealed record of something trivially safe. | Show every sealed entry per creator; feed the count of tries into the deflated Sharpe; per-wallet identity marks (live); minimum forward period before a listing earns a score. |
| **Trust: security** | No third-party audit yet (the site says so); one agent-limit failure would destroy the "chain-enforced" claim; Drift shows how fast Solana vaults can be drained. | Audit before subscriptions go live; keep the SPL-approval model (no pooled funds); publish the revoke path. |
| **Trust: front-running followers** | A caller buys, calls, then sells into followers' copies. | Seal at commit time (timestamp before followers see it); show the caller's own fills relative to the call when the wallet is linked. |
| **Liquidity** | Copies at size move thin perps books; Bullet is invite-only; venues churn (Drift, Zeta, Flash, Adrena). | Best-venue routing is already live; cap copy size per market by depth; show expected slippage on the copy sheet. |
| **Cold-start (the big one)** | A forward record needs time. By Dec 5 the oldest sealed record will be under three weeks old, and the beta is 321 people. Nothing is "proven" in 17 days. | Seed honestly with the 313 → 10 research book, clearly labelled backtest; start sealing calls **now**; recruit callers who bring crews; for the hackathon, sell the mechanism and the verifier, not the returns. |
| **Distribution** | Phantom and Jupiter can add copy trading on top of huge user bases. | Win on the record, which is a network asset (callers' histories live on XORR); stay neutral across venues; be the place a caller's proof lives. |
| **Positioning drift** | The landing currently sells the super-app list; a second headline about agents would split the story further. | One headline: copy trading with receipts. Everything else is a supporting proof. |

---

## 13. Recommendation

**Position XORR as "copy trading with receipts" for Solana, starting with non-US perps callers and their crews.**

Reasoning:
- **The category is understood, the gap is real.** Copy trading is a category people already pay for (10–30% profit shares on CEXs, 10% on Hyperliquid), yet every incumbent except on-chain vaults shows numbers the follower can't check, and none corrects for luck. In an era where AI produces millions of backtests, that gap widens every month.
- **It uses what XORR already has and is uniquely honest about.** Self-custody, user-signed trades, SPL-capped agents, a leaderboard that refuses uncheckable P&L, and a research book that published its own 97% failure rate are all evidence for "receipts". The breadth (7 perps venues, xStocks, predictions, memes) becomes "XORR can execute whatever the strategy trades", which no single-venue rival can say.
- **The beachhead brings both sides.** A caller moving a crew is supply and demand in one move, which matters with 321 beta seats and 17 days to the hackathon.
- **It avoids two losing fights.** "Super-app" fights Phantom's distribution; "agentic trading" walks into a collapsing hype cycle.

What has to be true before saying it publicly: proof point 1 (sealed calls with an independent verifier) must ship. Until then, internal and hackathon copy should say "building copy trading with receipts" and show the live parts.

### Open items for the founder
- Approve or change the category and beachhead.
- Decide the creator / XORR performance-fee split (benchmark: Darwinex 15/5).
- Commission a legal view on copy trading (EU/MiCA, US CFTC) before auto-executing subscriptions.
- Decide whether the landing headline changes from the super-app list (copy change only after approval).

### Unverified items (do not use publicly until confirmed)
- Telegram call-group prices; Axiom's copy-trade feature; Bybit tier table vs its "ten percent" rule text; Binance spot profit share; eToro tier rates; Drift/Velocity vaults today; 3Commas creator share; Almanak and Virtuals traction figures; Glider fee %; Cod3x status; Trenchers AI; Phantom swap fee (search summary only); the name "TradingKit"; Solana perps quarterly totals (conflicting sources).
