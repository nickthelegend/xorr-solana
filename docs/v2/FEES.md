# XORR v2 fees and execution — step 1

All new execution code is Solana-only, in `server/src/trade/`. No billing or additional signing authority is introduced.

## Jupiter Swap V2 integrator fee

| Setting                       | Behaviour                                                                                            |
| ----------------------------- | ---------------------------------------------------------------------------------------------------- |
| `XORR_REFERRAL_ACCOUNT` unset | No XORR fee. Order sheets and new receipts explicitly show **0% fee**.                               |
| `XORR_REFERRAL_ACCOUNT` set   | Jupiter referral-program account, **not** a wallet or a token account. Must be a valid public key.   |
| `XORR_FEE_BPS` absent         | 50 basis points = **0.5%**, provided the referral is configured and applied.                         |
| `XORR_FEE_BPS=0`              | Explicitly disable the XORR fee.                                                                     |
| Other `XORR_FEE_BPS` values   | Whole numbers from 50 to 255, matching V2's referral range. Invalid configuration refuses the quote. |
| `JUPITER_API_KEY`             | Required for Swap V2. Missing credentials report `Setup required: JUPITER_API_KEY`.                  |

The adapter calls `GET https://api.jup.ag/swap/v2/order` with `referralAccount` and `referralFee` only when enabled. Jupiter retains **20% of the integrator fee**, leaving XORR 80%; the user pays the quoted total, not an additional 20%. At 50 bps, the split is nominally 40 bps to XORR and 10 bps to Jupiter, before token rounding. [Jupiter fee and referral documentation](https://developers.jup.ag/docs/swap/order-and-execute#fees).

Initialize the referral token account for each fee mint through Jupiter's referral dashboard/SDK. This task creates no accounts and sends no setup transactions. A positive fee line requires the response's referral account, total fee rate, positive reported amount and fee mint to match, plus an initialized on-chain referral token account. The adapter checks both current ATA and legacy PDA derivations. Missing collection accounts show zero XORR fee instead of claiming revenue. [Jupiter Referral SDK](https://github.com/TeamRaccoons/referral).

**0% fee means zero XORR fee.** Jupiter's own default platform fee may still apply when no referral is active; the existing venue-fee line reports that separately. Pool fees, price impact, slippage and Solana network costs remain distinct. Fee amounts retain the provider's raw units and mint; no dollar amount is invented for an unknown fee token.

## Shared execution

1. `quoteJupiter` requests a real quote. Only Metis routes are eligible: these can execute directly on-chain without a market-maker signature or managed `/execute` call. The adapter requests v0, retaining compatibility with the installed SDK and wallets.
2. `prepareJupiterTrade` obtains the actual taker's transaction. A refreshed quote cannot lower the approved minimum output or raise its fee rate. Owner sales remain legacy transactions. Agent sales retain their existing seeded USDC destination accounts.
3. `prepareTrade` decompiles legacy/v0 instructions, resolves actual lookup tables and anchors a fresh blockhash. It simulates unsigned bytes with `sigVerify:false`, adds 20% CU headroom (maximum 1,400,000), and estimates priority price from the 75th percentile of recent writable-account fees. Priority cost is capped at 1,000,000 lamports. Fork/local preparation retains zero priority fee.
4. The final message, including its priority budget and any Sender tip, is simulated again **before signing**. The user signs through the existing Privy/external-wallet flow. Agents retain their existing delegation/cap checks; the pipeline reads no signing keys.
5. `sendTrade` verifies all Ed25519 signatures and the exact prepared message. Mainnet plus `HELIUS_API_KEY` uses Helius Sender's SWQOS-only tier with a **5,000 lamport tip**. Otherwise it uses the existing RPC. The tip is visible in preparation/receipt metadata and is signed with the trade. [Helius Sender tiers and requirements](https://www.helius.dev/docs/sending-transactions/sender).
6. Sender failure falls back to RPC with **identical signed bytes**, retaining one signature. Confirmation subscribes by websocket, recovers missed notifications with status reads, and uses the prepared transaction's actual expiry height. Listeners and timers are cleaned up. Uncertain confirmation returns the signature for reconciliation; it never rebuilds the order or triggers an automatic refund.

Receipts include the fee line, CU limit and measured consumption, priority price/cost, tip, actual sender, signature/slot, timestamps and `timeToLandedMs`. The timing is measured with a monotonic clock from first submission to observed **confirmed** status, excluding wallet approval time. It is not a guarantee of latency.

## Existing xStocks compatibility

Both existing Jupiter builders now use shared preparation; delegated swaps use the shared sender. Owner sale preparation returns an expiring, wallet-bound `tradeId`. After the wallet signs, `/xstocks/sell/send` accepts only the exact simulated message. Repeated sends for that handle share one promise. Handles last ten minutes and are bounded to 1,000; after a restart/expiry, request fresh preparation.

The existing quote defaults, fork AMM pins/slippage, owner signing, agent caps, destinations, position booking, notifications and endpoints are retained. Forks and keyless/unconfigured deployments retain their V1 quote/build routes. On mainnet, configuring `JUPITER_API_KEY` or a referral selects V2; an enabled V2 setup never silently falls back to a fee-free quote after failure. Existing clients without a trade handle retain their wallet broadcast path.

Buy/sell results and manual/agent audit records carry the shared receipt. Run receipts read that recorded metadata. Historical transactions without it say **Fee not recorded**; today's configuration cannot establish a historical fee. A missing post-trade balance read is pending accounting, never a quoted output reported as a fill.

## Other venues

Phoenix, Jupiter Perps, Jupiter Prediction, pm-AMM and Pump bonding curves are outside step 1. No additional XORR fee or referral collection is implemented for them here. Their actual documented mechanisms must be verified when each adapter is added; the Jupiter swap referral must not be represented as applying to them.

See [TESTING.md](./TESTING.md) for the real verification counts and remaining setup blockers. No transaction is broadcast by tests.

## Step 2: Phoenix and Jupiter Perps

Both adapters return a distinct **0% XORR fee** line. The Jupiter Swap referral
configuration is not applied to perps. Venue trading fees, borrow/funding,
network priority fees and any shared Sender tip remain separate.

Phoenix quotes use each live market's standard maker/taker rates and label that
account discounts are not assumed. FX markets can have different rates. Phoenix
also documents [referral discounts](https://docs.phoenix.trade/incentive-programs/referral-program.md)
and a [Flight builder fee](https://docs.phoenix.trade/phoenix/matching-engine/fees.md).
Set `XORR_PHOENIX_BUILDER` to a registered builder’s public authority to route opens, reduce-only closes and conditional orders through Flight. XORR sets the builder fee override to zero. Without this setting, the SDK builds direct Phoenix orders. Deposits and withdrawals use Phoenix and Ember. [Phoenix builder codes](https://docs.phoenix.trade/builder-codes)

The onboarding API can co-sign and broadcast,
so it is not called by this unsigned-only server.

Jupiter Perps fees and borrowing are decoded from mainnet Custody accounts. The
public [CLI request types](https://github.com/jup-ag/cli/blob/main/src/clients/PerpsClient.ts)
used for increase/decrease/TP/SL expose no integrator-fee input. No XORR revenue
is charged or claimed. API quotes and positions use micro-USD; the adapter
converts displayed monetary values to USD. Anonymous liquidation/fee quotes are
estimates; owner-specific build quotes come from Jupiter's real simulation.

## Step 3: Jupiter Prediction and pm-AMM

Prediction responses carry a separate **0% XORR fee** line. Jupiter Swap referral
configuration does not apply to these adapters.

[Jupiter's Prediction order schema](https://developers.jup.ag/docs/api-reference/prediction/create-order)
documents estimated protocol, venue and total fees in micro-USD, plus protected
buy/sell prices. The adapter preserves these exact fields from the real build.
The documented request schema has no integrator/referral-fee input; no additional
XORR collection is added or claimed. [Claims](https://developers.jup.ag/docs/prediction/claim-payouts)
have no venue claim fee. Actual Solana rent, priority costs and any shared Sender
tip remain separate. Without a funded public owner, the order builder can refuse
even a quote; no fee amount is invented for the failed build.

[pm-AMM](https://predict-pm-amm.dev/#3-whats-deployed) charges **2% on the USDC
leg**, split equally between the protocol DAO and market creator: 1% of the USDC
leg each. The port includes both on-chain fee recipient accounts, and quotes
deduct the fee on input for buys and output for sells. Winning-token redemption
has no claim fee. This is automatic creator monetization for the market's actual
authority, not a referral fee on someone else's market. XORR only earns that
creator share on markets it actually creates/controls; no funded mainnet XORR
creator or market deployment is introduced here. The amended keeper rollout
still requires separate work and explicit mainnet authorization. No synthetic
creator revenue or traction is reported.

## Step 4: memecoins

Routable/migrated memes reuse the existing Jupiter Swap V2 referral mechanism,
including actual acknowledgement and collection-account readiness. Unset or
unapplied referrals show **0% XORR fee**, never invented revenue. Jupiter and
route fees remain distinct from that line.

Active Pump SOL bonding curves use the official SDK's protocol/creator fee
calculation in the quoted output. The documented trade builders do not expose a
general XORR integrator-fee parameter; no extra transfer or unauthorized creator
fee is added. These trades therefore show **0% XORR fee**, with the provider fees
explicitly described as included. No Pump referral revenue is claimed.
See the [official Pump v3 trade contract](https://github.com/pump-fun/pump-public-docs/blob/main/docs/instructions/TRADE_V3.md).
The review sheet and actual sender receipt both display the XORR fee, priority
cost and Sender tip; base network fees and account rent remain additional.

## Step 9 additional perps

All additional venues currently show **0% XORR platform fee**. Venue execution
fees remain separate and live; zero XORR fee never means zero venue/gas cost.
Pacifica base rates come from `/info/fees`; Velocity comes from State fee tiers
plus per-market surcharge/adjustment; Bullet uses each symbol's fee arrays;
Bulk uses `/feeState` including instrument overrides. Adrena opening fee is
zero, while close/borrow costs are decoded separately; unpriced collateral
swaps do not qualify for best-venue ranking.

[Pacifica builder codes](https://pacifica.gitbook.io/docs/programs/builder-program.md)
and [Bulk builder codes](https://docs.bulk.trade/bulk-exchange/builder-codes.md)
require venue/account approval and configuration. None was supplied, so XORR
does not inject an unapproved code or collect a fee. Velocity documents
[builder revenue share](https://docs.velocity.exchange/developers/velocity-sdk/orders.md)
and [trading fees](https://docs.velocity.exchange/protocol/trading/trading-fees.md);
no approved builder index/referrer is configured. Bullet's reviewed public API
exposes venue fees, but no XORR integrator fee was verified/configured. Adrena
referrer profiles are existing protocol accounts; no XORR referrer is added.
See [the complete source table](./VENUES.md) for all venue fee evidence.

Venue-message receipts explicitly say submitted/unknown/rejected, never filled
or landed. Rollup gas and other unpriced costs are not displayed as zero fees.
