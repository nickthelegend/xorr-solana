# XORR · Solana Perps & Prediction Markets submission form

Updated 2026-11-29. Copy-ready field values; the long rationale, provenance ledger and demo script are in
[docs/hackathon/SUBMISSION.md](docs/hackathon/SUBMISSION.md), [WHY-PM-AMM.md](docs/hackathon/WHY-PM-AMM.md) and
[DEMO-SCRIPT.md](docs/hackathon/DEMO-SCRIPT.md). Nothing has been submitted.

## Event facts (read from the event page's own data on 2026-11-29)

| Item | Value |
|---|---|
| Event | [Perps and Prediction Markets](https://hackathons.solana.com/hackathons/perps-and-prediction-markets) |
| Launch | **2026-12-01 13:30 UTC** |
| Submission deadline | **2026-12-08 21:00 UTC**; late submissions aren't accepted. (`docs/hackathon/SUBMISSION.md` said Dec 5: wrong) |
| Judging ends | 2026-12-15 21:00 UTC |
| Tracks | Main track $100,000 (1st $50k, 2nd $30k, 3rd $20k; Solana Foundation judges, 1–10); Spark "Best use of the pm-AMM by PREDICT" $1,000 investment; OrbitFlare free RPC |
| Rules | The page's `rules` field is **null**: no build-during-event rule and no entries-per-team limit published. The guide says "14 days from launch to submission deadline"; the page says "One week to build" |
| What to submit | GitHub repo, live demo (devnet or mainnet), pitch video ≤ 3 min, technical video ≤ 5 min, team, up to 3 sponsor tracks (all optional) |

**One entry or two?** Nothing on the page limits entries per team. Nick's Nov 12 decision stands as
the recommendation: **one entry, XORR, with xorrpad as its hardware** (the Pad tab). A separate xorrpad
entry is allowed by the page but competes with XORR for the same judges. Ask in the Telegram
(https://t.me/sparkdotfun/4496) before filing two.

## Project info

| Field | Value |
|---|---|
| Project name | XORR |
| Short description (≤ 280) | Stocks, perps, prediction markets and memecoins in one Solana app, with agents that trade inside limits you sign once, and xorrpad, a hardware pad that reviews every trade. Perps on Phoenix and Jupiter; predictions on Jupiter and the pm-AMM. |
| Full description | Use the "Narrative", "Why pm-AMM", "Integration depth" and "Product today" rows of docs/hackathon/SUBMISSION.md, plus the mainnet facts below |
| Mainnet facts to state | v1 live on mainnet since 2026-09-25 (app.xorr.finance, `api.xorr.finance` reports `solana-mainnet`); v2 dry run on mainnet today: 92 live tests, 42 passed, 2 upstream failures, 48 need keys (docs/proof/mainnet-dryrun.json); v2 deploy is Nick's command (docs/MAINNET.md) |
| Sponsor track | Best use of the pm-AMM by PREDICT (Spark) |

## Links

| Field | Value |
|---|---|
| GitHub repository | TODO Nick: v2 lives in the private `nickthelegend/xorr-v2`; the public `xorr-solana` is v1. Publish the reviewed v2 or make the repo public before filing |
| Demo URL | https://app.xorr.finance (v1 today); v2 after `node scripts/deploy-executor.mjs executor` |
| Pitch video | TODO Nick (≤ 3 min, DEMO-SCRIPT.md) |
| Technical video | TODO Nick (≤ 5 min) |

## Team

TODO Nick: platform username, payout wallet, teammates (none invented).

## Prior work disclosure

XORR won Stocklana and existed before Dec 1; the provenance ledger in docs/hackathon/SUBMISSION.md
separates pre-v2 (`d3cd655` and earlier) from v2 (Nov 12 → `81aa946` on `mono-proto`). Work after
2026-12-01 13:30 UTC gets its own commit range here.
