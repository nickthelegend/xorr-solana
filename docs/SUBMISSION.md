# XORR · Solana Perps and Prediction Markets

Prepared December 3 for the registered team lead. Deadline **December 8, 2026 at 21:00 UTC**. [Verified event rules and form](HACKATHON-SOLANA.md)

## Project Info

**Project Name**

XORR

**Short Description**

Manage leveraged Solana positions and trade YES or NO from one wallet. XORR brings Jupiter and Phoenix perps, keeper-created pm-AMM markets, and a permission-limited trading agent to phone and web.

**Full Description**

A trader who hedges a position and buys an event outcome usually has to follow two different books. XORR shows the entry, mark, liquidation price and PnL for a perp alongside the trader’s prediction holdings. Owners review orders and sign with their own wallet. Jupiter Perps uses its execute relay after the owner signs. Phoenix can route open, close and conditional orders through its Flight builder program with a zero builder-fee override. Both support opening, adjusting collateral, setting take-profit and stop-loss, and closing.

XORR Markets uses the PREDICT pm-AMM. A keeper creates markets, traders buy either outcome, and liquidity providers deposit, withdraw and redeem paired outcomes. The activity view reports wallets, swaps, volume and creator fees with history coverage. Jupiter Prediction has a separate region and eligibility check. An agent can trade within an owner-approved allowance that the owner can revoke.

During the event we added selected-position collateral adjustments on both perps venues, connected keeper liquidity and outcome holdings to both clients, added the web activity view and made the local judge API boot without a signing delegate. The Expo and Next apps, agent permissions, venue adapters and the original fork lifecycle predate this work.

Perps evidence comes from unsigned simulations against real mainnet state. Keeper fill and LP evidence comes from a local validator running the devnet pm-AMM with test collateral. Yield, user counts and volume from that test are excluded from adoption claims. Oracle settlement and winner claims are blocked on PYTH_API_KEY. Jupiter Prediction execution is blocked pending the verified edge, an eligible account and credentials.

## Links

| Form field | Value for review |
| --- | --- |
| GitHub Repository | BLOCKED pending a judge-accessible v2 repository URL. The v2 remote is private. |
| Demo URL | BLOCKED pending a judge-accessible v2 build. The hosted app.xorr.finance build is the earlier release. |
| Pitch Video URL | BLOCKED pending the recorded v2 walkthrough and its URL. [Film brief](FILM-BRIEF.md) |
| Technical Video URL | Optional. No v2 technical video supplied. |

## Team & Contact

| Form field | Value for review |
| --- | --- |
| Contact for judges | BLOCKED pending Nick’s preferred contact. |
| Team invitations | Nick supplies the platform usernames of participating teammates. |
| Team lead | Nick confirms the registered platform account and linked Solana wallet. |

## Bounty Tracks

Enter the Solana Foundation main competition. Select **Best use of the pm-AMM by PREDICT** once the working v2 repository is public and the short demo is available. The activity shown in the fork demo comes from test wallets. [Event and track terms](HACKATHON-SOLANA.md)

## Review & Submit

The registered team lead reviews the contact, links, team and prior-work disclosure before filing. Submission is pending. [Release blockers](NICK.md)
