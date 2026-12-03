# XORR · 2 minutes 45 seconds

Start on the live product at 0:00. Record the current v2 build and the proof files from the same checkout. Keep captions outside the product UI.

| Time | Picture and action | Voice |
| --- | --- | --- |
| 0:00–0:15 | Open SOL in the live trading terminal. Put the mark and venue selector in frame. | “If I hedge SOL and buy an event outcome, I want to see what both trades did to my wallet.” |
| 0:15–0:42 | Switch between Jupiter and Phoenix. Review the entry ticket, then open an existing position. Point to entry, mark, liquidation and PnL. Show collateral, TP/SL and close controls. Cut to the recorded simulation slot when there is no funded signing wallet. | “I can change risk here. On Jupiter my wallet signs before the execute relay. Phoenix builds the instructions for my wallet.” |
| 0:42–1:05 | Move to Predict on the phone. Open a keeper market, review YES and NO, then show the two fork receipts with outcome balances. Open the Jupiter Prediction venue and leave its eligibility result visible. | “These two outcome balances came from buys on the keeper market. Jupiter checks eligibility before it offers an order.” |
| 1:05–1:33 | Show an LP deposit and withdrawal receipt. Show paired outcome redemption, then the activity view and its coverage. Label the test market, collateral unit and observed period. | “The maker supplies the curve. We count swaps, distinct wallets, volume and creator fees from the market’s history.” |
| 1:33–1:52 | Show the settlement state and the oracle requirement. Leave any missing price or winner unresolved. | “The keeper needs a signed Pyth price at expiry. This run had no PYTH_API_KEY, so there is no winner or claim receipt.” |
| 1:52–2:20 | Open Agents. Show the permission’s cap, expiry, venue limits and revoke control where available. Open its activity or its empty state. | “The agent can act only within the permission I give it. I can inspect the activity and revoke the permission.” |
| 2:20–2:45 | Return to the portfolio, then zoom in on the README proof table and one slot or signature. | “Perps ran as unsigned mainnet simulations. The pm-AMM fills ran on a local Solana fork with test mUSDC. We sent nothing to mainnet.” |

Use the original run’s proof file for any historical receipt in frame. If the v2 build lacks a funded account, show the actual setup state and its corresponding recorded receipt. Do not stage a signed order, production volume or an oracle result.
