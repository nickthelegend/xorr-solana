# XORR over MCP

`POST /mcp` on the XORR API is a Model Context Protocol server (Streamable HTTP, JSON answers, no sessions). Any MCP
client (Claude Code, Claude Desktop, ChatGPT connectors, Cursor, an agent framework) can read the Strategy Market with
it. Code: `server/src/mcp/routes.ts`, tests beside it.

Every tool is **read-only** and reads data that is already public. Writes (composing, listing, subscribing, trading)
stay in the app, behind a session and the user's own signature.

| Tool | What it answers |
|---|---|
| `market_stats` | Listed and sealed strategies, backtests run, variants tried, luck verdicts, live signals, Solana anchors, subscribers |
| `list_strategies` | Listings with luck verdict, live record and backtest KPIs; filters (kind, verdict, Sharpe, drawdown, trades, win rate, return, text) and 11 sorts |
| `strategy_report` | One strategy in full: KPIs, trade statistics (profit factor, long/short, exits, costs, distribution, streaks), walk-forward, luck and why, live record, costs and assumptions, thinned curves |
| `verify_strategy` | The sealed record recomputed from genesis and each Solana anchor read back from the chain |
| `research_book` | XORR's own walk-forward research: 313 strategies tested, the survivors (and the failures on request) |
| `luck_check` | The Deflated Sharpe Ratio for **any** backtest: give Sharpe, observations, periods per year and how many variants were tried |

## Connect

Claude Code:

```bash
claude mcp add --transport http xorr https://<api-host>/mcp
```

Local development: `http://localhost:8732/mcp`.

Raw JSON-RPC:

```bash
curl -s https://<api-host>/mcp -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"luck_check","arguments":{"sharpe":2.1,"observations":1500,"periodsPerYear":365,"trials":400}}}'
```

## Settings

- `XORR_WEB_URL`: the web app's public URL; answers then link each strategy to its page.
- `XORR_MCP_ALLOWED_ORIGINS`: browser origins allowed to call `/mcp`, comma-separated. Empty by default: a request with
  an `Origin` header is refused, so a web page cannot use a visitor's browser to reach the server.

The tools go through the same public routes the app uses, in process, so the market rate limit applies per caller
address (`x-forwarded-for` is passed through).

## What the luck check can and cannot say

It tests **selection luck**: whether a Sharpe ratio stands clear of what the best of N tries would show by chance. It
cannot see look-ahead bias, unrealistic fills, missing costs or a regime change. Only a sealed live record can, which is
why every XORR listing starts one the minute it is listed. Without `trialSharpeStdev` the check uses the estimate's own
noise, which is the most lenient choice; pass the spread of the tried variants' Sharpes when it is known.
