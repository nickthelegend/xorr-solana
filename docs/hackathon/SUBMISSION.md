# XORR — Perps and Prediction Markets submission pack

Prepared November 12, 2026 on local branch `xorr-v2`. **Draft for review, not submitted or deployed.** XORR is the sole entry; xorrpad is its hardware/“desk mode,” not a second entry.

## Event, eligibility and form status

[Official event and bounty brief](https://hackathons.solana.com/hackathons/perps-and-prediction-markets), checked November 12; **corrected 2026-11-29 from the page data: submission deadline 2026-12-08 21:00 UTC** (launch 2026-12-01 13:30 UTC); entry targets the main track and “Best use of the pm-AMM by PREDICT.” The page says the bounty needs working core integration, a public repository and a short demo. It identifies traction as the largest judging factor and describes the bounty as an investment, not a grant. [Official requirements](https://hackathons.solana.com/hackathons/perps-and-prediction-markets).

The public page currently says “Scheduled” and “one week to build”; it does **not** expose the authenticated submission form, exact start timestamp, deadline time zone or existing-project eligibility terms. We have not logged in or registered/submitted. Therefore the field inventory below is comprehensive submission copy, **not a claim to have verified every field label in the future form**. Reconcile it with the actual form before filing. Do not infer that November 12 commits fall inside the official window.

## Submission fields

| Field | Value / honest completion state |
| --- | --- |
| Project name | XORR |
| One-line description | A Solana trading app with recurring price-outcome markets and wallet-reviewed perp hedges powered by the pm-AMM. |
| Short description | XORR brings stocks, perps, predictions and memecoins into one four-tab app. XORR Markets uses PREDICT’s pm-AMM for recurring price thresholds, with a ported devnet keeper, creator-operated Pyth resolution evidence, public chain stats and matched payout proposals from open perps. Mainnet creation is blocked pending approval and funding. |
| Main track | Solana Perps and Prediction Markets |
| Sponsor bounty | Best use of the pm-AMM by PREDICT / Spark |
| Chain / networks | Solana only. Existing stock product uses mainnet; XORR keeper is devnet-only. Public stats explicitly distinguish mainnet USDC and devnet test mUSDC. |
| Project category | Trading application; recurring prediction markets; perp/prediction integration. |
| Website | https://xorr.finance — existing website, not a claim that this branch is deployed. |
| App / demo access | https://app.xorr.finance — existing app. Review this branch locally for v2; `/stats` is implemented locally and has not been published. |
| Public stats URL | Intended after approval/deployment: https://app.xorr.finance/stats (alias `/predict/stats`). Current runnable route: local web build `/stats`; never label the intended URL as live v2 evidence. |
| Repository | Existing README names https://github.com/nickthelegend/xorr-solana . Public availability and this branch’s publication are **unverified**; local work is never pushed by this task. Bounty public-code eligibility remains pending reviewer publication. |
| Branch / source snapshot | `xorr-v2`; baseline `d3cd655911d80d1c41db06a401399bc9ea06532c`; step 9 snapshot `4cf58ab`. Step 10 implementation range: `4cf58ab..79a07d5`; documentation/evidence hashes are recorded below. |
| Demo video URL (3 minutes) | **Pending recording/upload by owner.** Use [DEMO-SCRIPT.md](./DEMO-SCRIPT.md). No URL invented. |
| Technical walkthrough URL (5 minutes) | **Pending recording/upload by owner.** Script provided; not an existing video. |
| Screenshots / media | [Step 10 evidence](../v2/screens/step10-captures.json) and captures named there. Setup/error screenshots prove those states only. No successful trade, keeper cycle or iOS runtime inferred from a screenshot. |
| Team / team members / roles | Nick is named in the project direction. Legal name, full roster, roles and profile URLs: **owner to supply/verify**. Do not invent additional members. |
| Primary contact / email / X / Telegram | **Owner to supply explicitly**; not sourced from secrets or private accounts. |
| Recipient wallet / legal entity / jurisdiction | **Owner to provide in the official form if requested**. No signing key, credential or inferred address belongs here. |
| Previous project / awards / funding | **XORR existed before this entry and won Stocklana**, per owner instruction. The direction records funds raised. Award amount, funding amount, source links and detailed award category are not verified here; do not attribute them to this hackathon or imply a new award. |
| Build dates / eligible work | All known v2 commits here are dated November 12, 2026. Official window start is unverified. **No commit is currently certified as in-window work**. See provenance ledger; revise after the official rules are available. |
| Problem / audience | Traders make time-bounded price decisions across separate products. XORR’s intended loop is a recurring price view or an expiring payout alongside an existing perp, with one wallet and inspectable settlement. |
| Solution / narrative | Reuse XORR’s existing stock audience and wallet foundation to make recurring price questions a repeatable product. “Same market view, bounded outcome, one review.” This is a product hypothesis, not evidence that users have migrated. |
| Why now | The Solana pm-AMM supplies an available outcome-token venue; the new product work connects recurring markets to the existing trading app. No unsupported market-size or adoption forecast. |
| Why pm-AMM / alternatives | [WHY-PM-AMM.md](./WHY-PM-AMM.md): comparison with order books, LMSR, constant product and parimutuel; tradeoffs and model limits included. |
| Integration depth | Dedicated creator/template-PDA market filtering; hourly/daily templates; dynamic reserve accrual; six-direction swap math; unsigned transaction preparation, simulation and user signing; positions/claims; creator-operated oracle evidence; perp payout matching; chain-history stats. Code links below. Existing code is not a claim of a completed funded live workflow. |
| Product today | Source implemented and public-chain reads tested in prior steps; current blockers and per-step evidence below. End-to-end XORR market creation/trade/resolution/claim is **not verified operational**. |
| Traction / users / trades / volume / fees | **Unavailable for XORR until dedicated creator setup and complete chain history exist.** Use live `/stats`; no static number substituted. Devnet is test activity. Non-XORR market history, Stocklana awards, app analytics and protocol-wide totals are excluded. Unique signer wallets are not unique people; self-trades are included and organic acquisition is not proven. |
| Business model / standalone potential | Venue-documented creator fees can support market operation; swap referral collection is conditional on configured referral accounts. Test recurring participation, fee receipts, slippage and settlement reliability against LP/keeper costs. No projected revenue. Predictions can stand alone as XORR Markets even if the broader trading app is the initial distribution surface. |
| Hardware | xorrpad is XORR desk mode: existing BLE pairing/signals, Accept/Refuse, physical transaction review and hold-to-confirm. Hardware and its source repo predate this pack; do not claim a new hardware build or a tested physical device session here. |
| Architecture / stack | Expo + React Native/web, TypeScript, Hono executor, Solana wallet adapters/Privy, PREDICT SDK, Jupiter, venue-specific perps adapters, isolated devnet keeper and Pyth reads. The public stats page does not need Privy or a connected wallet. |
| Sponsors / dependencies / attribution | PREDICT pm-AMM/SDK, Paradigm research, Solana, Pyth, Jupiter and perps venues; xorrpad keeper/desk port acknowledged. No OrbitFlare usage or endorsement claimed. |
| Technical challenges | Near-expiry reserve accrual, exact collateral decimals, deduplicating multi-market history, creator/PDA attribution, missing archive history, exact-time oracle coverage, equity sessions, wallet binding and mixed venue transaction/message signing. |
| Security / limitations | Creator resolution and venue upgrade trust; no venue third-party audit claimed. Pyth bytes retained without independent signature verification in XORR. No guaranteed perp loss coverage. Setup, onboarding, live liquidity, funded simulations and jurisdiction notices can block trading. |
| Testing / reproducibility | [TESTING.md](../v2/TESTING.md), [keeper operator guide](../../server/keeper/README.md), and steps below. Read-only tests never create/fund/sign/send. |
| Roadmap | Verify official eligibility/window; provision creator/oracle access; complete real devnet lifecycle and hardware walkthrough; obtain Nick’s mainnet approval and funding before activation; measure actual mainnet repeat usage and fee receipts; record videos and publish reviewed code. These are pending actions, not shipped achievements. |
| License | PREDICT attribution is MIT per its docs; XORR licensing/public redistribution must be confirmed by owner from repository terms before publication. No license granted by this pack. |
| AI / assistance disclosure | This v2 hackathon pack, public stats implementation and verification were prepared with Codex. The project direction also records Claude-authored updates. This is not a statement that all historical project code was AI-written. |
| Originality / compliance / acknowledgments / terms | Disclose existing XORR and xorrpad work, source ports and dates below. Owner must review actual event terms, eligibility, bounty investment terms and any required declarations; nothing is signed or accepted by this pack. |
| Additional actual form fields | **Unknown until form is available.** Owner supplies identity/consent fields; map technical copy from this pack and preserve pending states. |

## Provenance: prior product versus v2 versus official window

The baseline is the local merge base of `xorr-v2` and `xorr-finance-waitlist`: **`d3cd655911d80d1c41db06a401399bc9ea06532c`**, dated November 12, 03:15:54 +05:30. This is an auditable source boundary, **not a verified Stocklana submission hash**. Its reachable history is pre-v2 work; retrieve the actual Stocklana submitted hash from the owner before asserting an exact award snapshot.

| Attribution | Commit range (`A..B` excludes A, includes B) | What it means |
| --- | --- | --- |
| Pre-v2 XORR / Stocklana foundation | History reachable from `d3cd655` | Stock trading, agent/delegation model, wallet/auth, existing app/design system, device integration and advanced tools already existed. Owner reports Stocklana win. Not newly built for this entry. |
| v2 spec / shared trade execution and fee policy | `d3cd655..dc4cbb4` | Local November 12 changes; original infrastructure and venue dependencies remain attributed. |
| Expanded scope and initial perps | `dc4cbb4..0053f2c` | Spec decisions plus Phoenix/Jupiter adapters and live verification routes. |
| Prediction adapters | `0053f2c..f584d6b` | Jupiter Prediction and mainnet-USDC pm-AMM reads/unsigned preparation. pm-AMM itself is external. |
| Memes | `f584d6b..c9391b3` | Feeds, safety reads, wallet-reviewed trade paths and measured blockers. |
| Four-tab shell | `c9391b3..108c927` | Home/Trade/Agent/You; existing advanced screens re-homed, not removed. |
| Shared trade UI | `108c927..ce2c4af` | Four-segment asset/order UI and wallet-bound preparation. |
| Agent/You and polish | `ce2c4af..23bd3ed` | Condensed navigation, retained controls, narrow-screen/reduced-motion work and evidence. |
| XORR Markets / hedge / keeper port | `23bd3ed..f32b969` | Port from pre-existing xorrpad desk/keeper; recurring templates, oracle evidence, chain stats and matching. Do not claim the source keeper was invented here. |
| Remaining perps venues | `f32b969..4cf58ab` | Public interface research/registration, best-venue routing and wallet-message review; live limitations remain. |
| Step 10 public stats implementation | `4cf58ab..79a07d5` | November 12 additions to chain proof links, public routes, auth-independent mounting and real capture tooling. Local only. |
| Step 10 submission documents | Documentation commit following `79a07d5`; exact hash recorded in the verification section below | This rationale, submission copy and both scripts. Documentation does not make older code eligible. |
| Verified work inside official hackathon window | **None verified yet** | All rows above must be treated as pre-window or eligibility-unconfirmed until the organizer’s start/end timestamps and existing-project rules are recorded. Do not relabel old code by making a new commit during the event. |

Reproduce the boundary and timestamps without reading configuration or secrets:

```sh
git merge-base xorr-v2 xorr-finance-waitlist
git log --reverse --format='%H %aI %s' d3cd655..xorr-v2
git diff --stat d3cd655..4cf58ab
# Once exact organizer timestamps are verified (replace the labels, do not guess):
git log --since='<official-start-with-offset>' --until='<official-end-with-offset>' --format='%H %aI %s' xorr-v2
```

Timestamps alone do not prove authorship, original creation time, or eligibility. Preserve the original hashes, source port history and explicit owner disclosures. Append any genuine event-window implementation as a separate range with its actual dates.

## Evidence map and current limits

- [pm-AMM adapter](../../server/src/venues/predict/pmamm.ts), [math/accrual](../../server/src/venues/predict/pmamm-math.ts), [XORR identity and stats](../../server/src/venues/predict/xorr.ts), [history scanner](../../server/keeper/stats.mjs), [public page](../../app/stats.tsx).
- [Keeper and evidence rules](../../server/keeper/README.md), [markets and activation blockers](../v2/XORR-MARKETS.md), [fees](../v2/FEES.md), [perps venues](../v2/VENUES.md).
- Prior step 9 root suite: 2,945 passed, 4 skipped. Prior live perps run: 39 passed, 16 blocked, 1 RPC-429 failure; isolated failing candidate later passed. Those are **historical measurements**, not this pack’s test totals. See the step 10 section of [TESTING.md](../v2/TESTING.md) for this run.
- Missing creator setup, `PYTH_API_KEY`, actual funded trader/session and live matching markets block a real XORR lifecycle. The stats page must render that limitation rather than fake activity. A non-XORR devnet scanner test is parser evidence only.
- xorrpad source is unchanged by this task. Physical pairing/review is not verified in this run. Authenticated trading and iOS simulator runtime still require real setup; web/iOS exports are build evidence only.

## Judge reproduction

Use a publicly configured executor with a dedicated creator **public address** and the correct cluster RPC/archive history. No wallet is needed for stats. Never mount the keeper signing file into the HTTP process. For a local review, use only already-exported environment values; these commands do not load env files:

```sh
XORR_TEST_NO_ENV_FILE=1 DOTENV_CONFIG_PATH=/dev/null npm test -- --maxWorkers=4
EXPO_NO_DOTENV=1 npm run typecheck
EXPO_NO_DOTENV=1 npm run typecheck --prefix server
cd server
LIVE=1 npx vitest run --config vitest.predict.config.ts src/venues/predict/xorr.live.test.ts
cd ..
EXPO_NO_DOTENV=1 EXPO_PUBLIC_XORR_CHAIN=solana-mainnet CI=1 npx expo start --web --localhost --port 8730
# Open /stats and /predict/stats, compare mainnet with devnet, then stop Expo by PID.
```

For the actual recording, use real runtime identity and a real wallet; request user signing only for an intentionally reviewed trade. Missing setup is a recording blocker, not permission to stage a fill. Keeper operation is documented separately and is not a test.

## Pre-filing fields to finalize

Official form schema/window/time zone and existing-project eligibility; owner/team/contact fields; public reviewed source URL and eligible commit range; actual creator addresses and chain evidence; a real working lifecycle; recording URLs; any required legal/recipient declarations. These are transparently pending, so this pack is not represented as filing-ready. No deployment, push, registration, investment acceptance or submission was performed.


## Exact step 10 local commits

- Public stats implementation: `4cf58ab..79a07d575c06c73a0a75db820d8828f45b1e44a9`.
- Initial submission documents: `79a07d5..23858f5` (November 12, 2026).
- Verification records and this exact ledger follow in a separate local commit;
  inspect `git log --format='%H %aI %s' 23858f5..xorr-v2` for its immutable hash.
  These dates remain eligibility-unconfirmed, not certified in-window work.

This run: 2,948 unit tests passed, 4 skipped; actual-chain suite 4 passed,
6 setup-blocked. Six public web setup-state captures passed review. Both bundle
exports passed; no iOS simulator or actual XORR lifecycle/traction pass is claimed.
See [step 10 verification](../v2/TESTING.md#step-10--hackathon-pack-and-public-pm-amm-traction-2026-11-12).
