# Long Tail submission: XORR Radar (paste-ready)

Event: Long Tail, a CoinGecko API hackathon on Solana. Track: **Trading & Financial Markets**.
Listing: https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data
Deadline: **15 December 2026, 23:59 UTC**. Submit on Superteam Earn with Nick's Earn profile.

| Item | Value |
| --- | --- |
| Live demo | https://xorr-radar.vercel.app (no account needed) |
| API | https://xorr-radar-api.201-18-198-162.sslip.io/health |
| Repository | https://github.com/nickthelegend/xorr-solana/tree/mono-proto |
| Film (2:12, unlisted, anyone with the link; recorded live on the hosted demo with the Demo key, the dry-run wait shown at 4× speed) | https://youtu.be/h7ADZ0G7yPI |

---

### Public GitHub repository

https://github.com/nickthelegend/xorr-solana/tree/mono-proto

### Demo video, up to 3 minutes (YouTube, Loom or X), viewable by anyone with the link

https://youtu.be/h7ADZ0G7yPI

### Project name and one-line pitch

XORR Radar: an agent that reads Solana's long tail through CoinGecko, tells you which trade is worth taking and why,
proves on Solana mainnet that the trade would go through before you sign, and grades its own past calls on CoinGecko
OHLCV.

Live demo: https://xorr-radar.vercel.app

### What role does Coingecko API play in your project?

CoinGecko is Radar's data source; without it there is no product.

- **Finding tokens:** trending searches (`/search/trending`), plus the Solana Meme and Solana Ecosystem categories
  (`/coins/markets?category=…`).
- **Keeping only Solana-native tokens:** CoinGecko's platform data (`/coins/list?include_platform=true`) keeps tokens
  whose first platform is Solana. It drops wrapped, bridged and staked copies, stablecoins and majors.
- **Scoring each token from 0 to 100:**
  - trending rank;
  - 1h and 24h momentum;
  - buyers per seller this hour;
  - pool liquidity;
  - turnover against market cap;
  - 7-day trend.
- **Risk flags:**
  - thin pools under $100k;
  - no pool;
  - sellers leading;
  - a token that already ran 80% in a day;
  - a falling knife (down 40% or more in 7 days);
  - FDV at least 2× market cap (supply still to unlock);
  - pools younger than 72 hours.
- **Pitch size:** at most 0.2% of the token's pool liquidity, so Radar never pitches more than the pool can absorb.
- **The token page:**
  - coin detail and tickers (`/coins/{id}`), for every exchange the token trades on;
  - the 7-day hourly chart (`/coins/{id}/market_chart`);
  - its Solana pools from CoinGecko's onchain API (`/onchain/networks/solana/tokens/multi/…?include=top_pools`), which
    gives pool liquidity, buyers and sellers in the last hour, and pool age.
- **Track record:** every scan is written down when made, then graded on CoinGecko's onchain hourly OHLCV
  (`/onchain/networks/solana/pools/{pool}/ohlcv/hour`) 1h, 4h and 24h later. That gives the median move and the share
  up for Radar's #1, Take/Watch, Pass and Avoid against every row scanned, out of sample, with the data window shown.
- **Watchlist alerts:** saved tokens are checked against `/coins/markets?ids=` (price, all-time high and its date) and
  the onchain pools (1h and 24h volume, liquidity). They raise a volume-spike, liquidity-drop or new-high alert as a
  browser notification, or on Telegram where the server has a bot.
- **Shareable card:** a server-drawn 1200×630 card per token (score, verdict, pitch, CoinGecko's 7-day price),
  attributed to CoinGecko with the time of the read, used as the link's preview image on X and Telegram.
- **Keys:** every call goes to CoinGecko's official API with a Demo key. The key lives in the server's environment and
  is never in the browser or the repo.
- **Ask Radar:** Claude, with tools that call the same CoinGecko-backed functions, and every tool call shown above the
  answer.
- **MCP:** the same reads, the track record included, are available as MCP tools for other agents.
- **Attribution:** "Data provided by CoinGecko" appears wherever its data shows.

### How does your project use Solana?

- **Live Jupiter quote on mainnet.** Every pitch comes with one for the exact USDC size, showing route, price impact and
  slot. Mint decimals come from Solana RPC (`getTokenSupply`).
- **Dry-run on mainnet.** Radar builds the real Jupiter swap transaction for the pitch and runs `simulateTransaction` on
  Solana mainnet. Nothing is signed or sent. It shows whether the trade executes right now, with the slot, compute
  units, programs invoked (Jupiter v6 and the AMMs on the route) and the SHA-256 of the transaction bytes.
- **The simulation's wallet.** It runs as a public wallet read from the chain: the signer of a recent Jupiter swap that
  still holds USDC and SOL (`getSignaturesForAddress`, `getTransaction`, `getMultipleAccounts`,
  `getTokenAccountsByOwner`). The UI names that wallet.
- **Taking the trade.** *Take it* opens XORR's own Solana ticket for that mint, and the user signs with their own wallet.

### Team members' X handles

NICK: paste each participating team member's X handle here.

### Any feedback on building with Coingecko API? (optional)

- We built on the keyless tier first, then moved to a Demo key for the official `/onchain` endpoints; the switch was
  one environment variable. `/coins/list?include_platform=true` (about 4 MB) is the one
  call that makes "only Solana-native tokens" possible, and it deserves a mention in the Solana docs.
- `/onchain/*` returns 401 without a key, while the GeckoTerminal public API answers with the same JSON shape. A sentence
  in the docs saying so would save keyless builders time.
- Under load, the public tiers answer 429 in bursts. A `Retry-After` header would let clients back off precisely.

---

Before submitting:
- [x] The CoinGecko Demo key is set on the hosted API (`/opt/hk/xorr-radar/deploy/radar/.env`, mode 600) and locally
      in `.env` (gitignored).
- [ ] Optional: claim the Analyst key by **12 Dec, 23:59 UTC** (https://tally.so/r/4arjxO). To use it, set
      `COINGECKO_API_KEY` and `COINGECKO_PLAN=pro` in that `.env`, then redeploy (see the compose file header).
- [ ] Fill in the X handles above.
- [ ] Submit on Superteam Earn. Accepting the platform's terms is Nick's click.
