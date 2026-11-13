# Solana mainnet perps

Step 9 adds Pacifica, Adrena, Velocity, Bullet and Bulk alongside the original
Phoenix/Jupiter port. The complete nine-venue evidence table, exclusions and
verification limitations are in [VENUES.md](../../../../docs/v2/VENUES.md).
`GET /perps/markets` discovers/group markets across all registered interfaces,
returning per-venue errors without hiding healthy venues.

Ported from `xorrpad/desk/main/chains/phoenix.mjs`, `jupperps.mjs`,
`jupperps-accounts.json` and `xorrpad/docs/VENUES.md`. Adapters never instantiate
signers, load secret files, submit transactions or call a provider execute route.
HTTP routes are mounted behind the existing app authentication middleware.

## API

- `GET /perps/venues`
- `GET /perps/:venue/markets`
- `GET /perps/:venue/mark?market=SOL`
- `GET /perps/:venue/funding?market=SOL`
- `GET /perps/:venue/quote?market=SOL&side=long&usd=10&leverage=2`
- `GET /perps/quote?market=SOL&side=long&usd=10&leverage=2[&owner=<public-key>]`: all eight interfaces, best and alternatives. With `owner`, each alternative carries that wallet's live `onboarding` and `bestReady` is the best venue it can open on now.
- `GET /perps/:venue/positions?owner=<public-key>`
- `GET /perps/:venue/onboarding?owner=<public-key>[&usd=]` (any venue); `GET /perps/phoenix/onboarding` keeps Phoenix's detailed state fields and adds the same steps.
- `POST /perps/phoenix/onboarding/register`: `{owner}`. Returns a venue co-signed review (`tradeId`, `transaction`).
- `POST /perps/phoenix/onboarding/deposit`: `{owner,usdc,traderPdaIndex?,subaccountIndex?}`. Returns an unsigned transaction.
- `POST /perps/velocity/onboarding/deposit`: `{owner,usdt,subaccountIndex?}`. Creates the user if needed, then deposits USDT. Returns an unsigned transaction.
- `POST /perps/:venue/open`: `{owner,market,side,usd,leverage,slippageBps?}`
- `POST /perps/:venue/close`: `{owner,market,position?,slippageBps?}`
- `POST /perps/:venue/tpsl`: `{owner,market,position?,takeProfit?,stopLoss?,slippageBps?}`

Venue IDs are `phoenix`, `jupperps`, `pacifica`, `adrena`, `velocity`, `bullet`,
`bulk` and `gmtrade`. Phoenix accepts optional
`traderPdaIndex` and `subaccountIndex` on account reads and builds. Jupiter close
and TP/SL require the exact `position` public key, checked against that owner's
live positions. All closes are entire-position reductions. TP/SL acts on an
existing position, covers 100%, and is never silently ignored on open. Passing
unsupported fields to an HTTP build is rejected.

`usd` is collateral **USD**, not notional. Phoenix sizes a market IOC from live
book depth and live lot/tier/risk parameters. Its order does not deposit
collateral or set account leverage. A cross-account liquidation estimate
excludes other positions, open orders and future funding. Isolated-only markets
require a nonzero isolated subaccount. Market closes set `ReduceOnly` and use the
absolute live position size; ambiguous subaccounts are rejected. TP/SL uses
native position conditional orders, creates their account when absent, and
converts dollar prices to the market's tick scale using the SDK.

Phoenix reports actual exchange gating, trader capabilities and the selected
subaccount's collateral. States include `needs_registration`, `needs_activation`,
`needs_subaccount`, `needs_funding`, `reduce_only`, `frozen`, `ready` and
`ready_via_cold_activation`. Nonzero trader PDA indexes cannot activate under
gating. Registration and funding remain user actions in Phoenix: the documented
activation endpoints can co-sign **and broadcast**, so this server does not call
them. `buildOpenCandidate` is a raw diagnostic used only by read-only tests;
HTTP returns only fully prepared/simulated orders, or BLOCKED.

Jupiter anonymous quotes are indicative oracle quotes, using the live Pool and
Custody accounts for entry/impact fees, borrowing rates, size/leverage limits and
available reserves. Its funding endpoint explicitly describes **borrow costs**,
not a payment between longs and shorts. Liquidation uses entry/exit fees and the
live maximum leverage maintenance threshold; collateral conversion, an existing
position and future borrow are excluded. The owner-specific increase builder
returns Jupiter's simulation-based liquidation estimate. API USD values are
integer micro-USD: positions/build quotes are converted to dollars, and TP/SL
prices are converted back to micro-USD. Raw fields are labeled separately.

Every Solana transaction builder checks an empty signature array and an explicit on-curve
wallet as the only signer/payer, then calls shared `prepareTrade`: genesis guard,
real lookup tables, fresh blockhash, sigVerify:false simulation, recent priority
fees, CU sizing, and final unsigned simulation. Required keeper co-signatures
that cannot simulate directly are returned as BLOCKED, never sent through
Jupiter `/transaction/execute`. The user signs using their existing wallet.
There is no new agent execution/delegation path; Solana transactions retain the shared sender.

Pacifica, Bullet and Bulk builders instead return `signing: "message"`, exact
base64 bytes, public owner, fixed endpoint, immutable request body and expiry.
They cannot simulate as Solana transactions. The shared order sheet obtains the
owner's signature using existing Privy/external Solana wallets, then calls the
authenticated `/trade/message/send` endpoint. `message-orders.ts` verifies
Ed25519 signatures against server-stored review bytes and never accepts an
arbitrary URL/body from the client. Reviews expire after 30 seconds; state is
marked started before I/O and never retried automatically. Status is submitted,
rejected or unknown, never a fabricated fill. The cache is process-local: a
restart/other worker cannot recover a review and requires checking venue history.
`GET /trade/message/status/:tradeId` is wallet-bound. Tests never submit.

Adrena uses `adrena-accounts.json`, a transitive account/type/instruction subset
of [AdrenaFoundation/adrena-abi at 73f7f911](https://github.com/AdrenaFoundation/adrena-abi/tree/73f7f911f1311fc76b1d89e1648ad8424aa9efae),
Apache-2.0. It is encoded/decoded by the existing Anchor dependency. SDK source
instruction/PDA patterns are from [adrena-sdk-ts](https://github.com/AdrenaFoundation/adrena-sdk-ts).
No SDK entrypoint, environment-file loader, key helper or auto-send method is
used. Legacy crypto feed IDs can be zero; match oracle names, select the newest
cached feed and reject stale values. Unpriced USDC-to-principal swaps on crypto
longs are excluded from ranking. Transaction builds must pass mainnet simulation.

Velocity uses its new program, actual market accounts and USDT collateral.
Polling loaders use no repeating interval and every client unsubscribes in a
finally block. DLOB quotes exclude non-firm indicative sources and check slot
freshness. Opens/closes use atomic place-and-take IOC; triggers remain separate.
Bullet's binary encoder pins the live rollup schema, including its actual TP/SL
struct rather than stale prose examples. Bulk uses `bulk-keychain` 0.1.32's
external-wallet preparation only; its invalid generated TypeScript declaration
uses a reserved `delete` parameter, so a narrow typed require loads that function.

Additional RPC fallbacks are `ADRENA_RPC` and `VELOCITY_RPC`, then the shared
mainnet RPC. Genesis checks are cached for 60 seconds per endpoint and failed
checks are evicted. No endpoint or raw upstream error is exposed to clients.

Missing account setup returns `Setup required: PHOENIX_AUTHORITY` or
`Setup required: JUPPERPS_AUTHORITY`; these are **public wallet addresses**.
RPCs use `PHOENIX_RPC` / `JUPPERPS_RPC`, falling back to `SOLANA_RPC_URL` and then
public mainnet RPC. No API key is required for the two read APIs. Snapshots and
Phoenix books have a 15-second cache; errors are evicted. No fake data fallback.

## For the web app: routing, onboarding and transports (2026-11-13)

### The order flow

1. **Rank.** `GET /perps/quote?...&owner=<wallet>` ranks every venue by entry price including fee. Read `bestReady` (the best venue this wallet can open on now), or `best` with each alternative's `onboarding`.
2. **Prepare.** `POST /trade/prepare` with `{kind:'perps', venue, action:'long'|'short'|'close'|'tpsl', market, amount, leverage, slippageBps, ...}`. Any of the eight venues can be chosen. The response depends on `signing`:
   - `external` (Phoenix, Velocity, GMTrade, and Jupiter when wallet-only): an unsigned transaction. The wallet signs it, then `POST /trade/send {tradeId, transaction}`.
   - `cosigned` (Jupiter `/v2`, Phoenix registration): sign the `transaction` bytes **unchanged**, then `POST /trade/cosigned/send {tradeId, transaction}`. The venue adds its signature and broadcasts. Check `GET /trade/cosigned/status/:tradeId`.
   - `message` (Pacifica, Bullet, Bulk): sign `messageToSign`, then `POST /trade/message/send {tradeId, signature}`.
3. **Onboard instead of dead-ending.** When an open fails because the wallet is not set up on that venue, the answer is HTTP 409 with `{ needs: 'onboarding', venue, canOpen: false, state, steps: [...] }`.

### Onboarding steps

Each step is `{ id, title, detail, done, kind, build?, url? }`:

- `kind:'build'` carries `build: {method:'POST', path, body}`. Call it, and the result is signed and sent like any order.
- `kind:'wallet'` is a balance the wallet must hold.
- `kind:'venue'` is a step the venue only documents in its own app (`url`).

| Venue | Steps |
| --- | --- |
| Phoenix | `fund_sol`, `register` (build, co-signed), `activate` (venue: gated invite/referral), `subaccount` (venue, isolated markets), `deposit` (build), `fund_usdc` |
| Velocity | `fund_sol`, `deposit` (build: creates the user if missing, then deposits USDT), `fund_usdt` |
| Jupiter, GMTrade | `fund_sol`, `fund_usdc`. No venue account; collateral is paid with the order. |
| Adrena | `venue_oracle`: blocked while its oracle cache is stale (winding down), then `fund_sol`, `fund_usdc` |
| Pacifica, Bulk | `deposit` (venue: no public deposit builder is documented) |
| Bullet | `account` (venue: restricted-access account plus deposit at app.bullet.xyz) |

`GET /perps/venues` also reports each venue's `transport`: `wallet`, `venue-cosigned`, `message` or `keeper-order`.

### GMTrade

- Its orders create a keeper order: the confirmed transaction escrows collateral, and the fill comes later.
- `pool` names the GMX pool. Closes and TP/SL accept the `position` address that `GET /perps/gmtrade/positions` returns.

### Velocity compute budget

Velocity place-and-take orders use a 2.5× compute margin. Book matching consumed more at replay than in the first simulation.

## Sources

- GMTrade: [gmsol-labs/gmx-solana](https://github.com/gmsol-labs/gmx-solana) (BSL-1.1 plus GMX conditions), on-chain IDL 0.11.0, `@gmsol-labs/gmsol-sdk` 0.11.0 `create_orders`/`Simulator`; Pyth push oracle [`PriceUpdateV2`](https://github.com/pyth-network/pyth-crosschain/tree/main/target_chains/solana) accounts.
- Jupiter `/v2` co-signed execution: [jup-ag/cli PerpsCommand `signAndExecute`](https://github.com/jup-ag/cli/blob/main/src/commands/PerpsCommand.ts).
- Phoenix registration and deposit: [register](https://docs.phoenix.trade/sdk/register.md), [collateral](https://docs.phoenix.trade/sdk/collateral.md).

- [Phoenix exchange/market data](https://docs.phoenix.trade/sdk/markets.md),
  [orders/conditionals](https://docs.phoenix.trade/sdk/orders.md),
  [margin SDK](https://docs.phoenix.trade/sdk/margin.md),
  [account model](https://docs.phoenix.trade/sdk/accounts.md),
  [onboarding](https://docs.phoenix.trade/sdk/register.md).
- [Jupiter official CLI PerpsClient](https://github.com/jup-ag/cli/blob/main/src/clients/PerpsClient.ts)
  and [PerpsCommand](https://github.com/jup-ag/cli/blob/main/src/commands/PerpsCommand.ts):
  `/v2` builds, TP/SL fields and micro-USD conversion.
- [Jupiter Position](https://developers.jup.ag/docs/perps/position-account.md),
  [Custody](https://developers.jup.ag/docs/perps/custody-account.md) and
  [Pool](https://developers.jup.ag/docs/perps/pool-account.md).
- Read-only `jupiter-accounts.json` retains the desk's modern Anchor IDL subset,
  sourced from the [Jupiter-linked reference IDL](https://github.com/julianfssen/jupiter-perps-anchor-idl-parsing/blob/630cfd72cad499f45453a53383d7ac6d3e09e022/src/idl/jupiter-perpetuals-idl.ts).
  Fee/borrow math follows that revision's `get-borrow-fee-and-funding-rate.ts`
  and `price-impact-fee.ts`. Liquidation math follows
  [get-liquidation-price.ts](https://github.com/julianfssen/jupiter-perps-anchor-idl-parsing/blob/main/src/examples/get-liquidation-price.ts).
