# Memes: Solana mainnet

GeckoTerminal feeds, token market data and five-minute pool closes; on-chain
mint/freeze authorities and largest-account concentration; RugCheck holders,
risks and per-pool LP-lock reports. Failed evidence remains null/Unknown. Market
cap stays null when unverified: FDV is a separate field, never substituted.
The primary chart pool comes from the token's own GeckoTerminal relationships.

All routes are mounted behind the existing authentication, quota and idempotency
middleware. Private wallet operations resolve the authenticated user's active
Solana-mainnet wallet; the body cannot select another owner.

| Method | Route | Result |
| --- | --- | --- |
| GET | `/memes/feed?kind=trending\|new&page=1` | Solana pools, observation timestamp, safety badge (Unchecked until inspected) |
| GET | `/memes/tokens/:mint` | Price, market cap, FDV, liquidity, primary pool, safety and partial-data notices |
| GET | `/memes/tokens/:mint/safety` | On-chain authorities, concentration, holder count, LP evidence and heuristic |
| GET | `/memes/pools/:pool/chart` | Real chronological OHLCV, five-minute candles |
| GET | `/memes/tokens/:mint/balance` | Authenticated wallet's spendable associated token account (ATA) |
| GET | `/memes/presets` | Default 0.1/0.5/1 SOL and 25/50/100% sells |
| POST | `/memes/prepare` | Simulated unsigned bytes and wallet-bound `tradeId` |
| POST | `/memes/send` | Exact wallet-signed message through step 1's sender, measured receipt |
| GET | `/memes/status/:signature` | Read-only chain reconciliation; retained receipt when available |
| GET | `/memes/latency` | Wallet-scoped landed samples and p50/p95; null when unmeasured |

Buy body: `{ "mint": "<public mint>", "action": "buy", "sol": "0.1", "slippageBps": 100 }`.
Sell body: `{ "mint": "<public mint>", "action": "sell", "percent": 25, "slippageBps": 100 }`.
Amounts are decimal strings converted exactly to u64 raw units. Sells floor the
percentage of the **spendable ATA**, the account both routers debit. Tokens in
other accounts, staked tokens and frozen balances are excluded and labeled.
Send body: `{ "tradeId": "<returned UUID>", "transaction": "<wallet-signed base64>" }`.
No server wallet, delegate key, automatic consent or managed Jupiter execute call
is introduced. A prepare is not a fill.

Routing checks the real Pump program-owned curve PDA. Active SOL-paired curves
use `@pump-fun/pump-sdk` exact-quote-in v3 buys and v3 sells, with protocol/creator
fees included, exact integer output floors and partial fills disabled. Completed
or absent curves use step 1's Jupiter Swap V2 Metis path, including routes through
PumpSwap after migration. Curve completion is reread during build. A migration
race, unsupported quote currency, cashback-specific builder requirement or
unsupported token extension fails visibly; no minimum is relaxed. Token-2022
metadata/group extensions are supported; transfer hooks/fees, permanent delegates
and other extensions require explicit additional integration before trading.

Both builders use step 1's double `sigVerify:false` simulation, measured CU
limits, recent-fee priority estimate, signed Helius Sender tip when configured,
exact-message/signature verification and websocket confirmation. The original
prepared message is never restamped after wallet review. Repeated sends share
step 1's promise; uncertain sends must be reconciled by signature. Trade handles
are process-local and expire after ten minutes. The client persists the public
pending signature per wallet before sending, including across navigation/reloads.
It blocks additional orders until that signature is confirmed or failed. A
signature that never lands requires manual reconciliation, not blind replacement.

The `/memes` screens use existing XORR components/tokens, allow opening a mint,
quick-buy amount editing, percentage sells, a fee/slippage review and a hold to
open the wallet signature request. Preset edits are local to the open page.
Explore → Markets → Memes links the new flow without removing existing screens.

The score is an explicitly labeled XORR heuristic (higher is lower risk), not
RugCheck's risk score. Mint authority costs 30 points, freeze 25, concentration
over 50% costs 25 (over 25% costs 15); missing concentration costs 20. Unknown or
less than 95% reported LP locks cost 20; missing RugCheck costs 20; token
extensions cost 15; any reported danger costs 30; a reported rug sets zero.
Missing concentration, LP evidence or a complete RugCheck risks/score report
forces Unknown even with a high numeric result. No badge promises safety.
The top-ten concentration is **token accounts**, including pool vaults, not a
claim to identify ten beneficial owners. RugCheck's top-holder records are also
returned separately. LP claims are provider-reported, pool-specific snapshots,
not independently verified permanent locks; expiry and concentrated positions
need independent assessment. Holders are the provider's reported count.

Bounded single-flight caches use GeckoTerminal's published 60-second freshness,
30-second safety snapshots and a five-minute genesis-validated connection.
An inspected token's badge appears on subsequent feed reads for 30 seconds;
uninspected tokens never get an invented favorable score. Missing upstream data
is exposed, rather than replaced with cached demo prices or fictitious fills.

Sources (checked 2026-11-12):
- [GeckoTerminal public API, version, freshness and limits](https://api.geckoterminal.com/docs/index.html)
- [RugCheck public API](https://api.rugcheck.xyz/swagger/index.html), real `/v1/tokens/{id}/report` response
- [Official Pump program and SDK documentation](https://github.com/pump-fun/pump-public-docs)
- [Pump v3 instruction contract](https://github.com/pump-fun/pump-public-docs/blob/main/docs/instructions/TRADE_V3.md)
- [Jupiter Swap V2](https://developers.jup.ag/docs/swap/order-and-execute)

Run the standalone suite from `server/` without secret-file loaders:
`MEMES_RPC=<mainnet RPC> LIVE=1 DOTENV_CONFIG_PATH=/dev/null ./node_modules/.bin/vitest run --config vitest.memes.config.ts`.
Missing credentials/public funded owners and known provider outages are explicit
BLOCKED skips. Assertions and decoding failures remain failures. Tests never send.
