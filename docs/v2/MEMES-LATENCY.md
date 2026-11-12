# Step 4 latency observations

2026-11-12, local branch `xorr-v2`. Real provider requests and mainnet reads,
with exported public-node RPC configuration; no secret files loaded. These are
single observations, not benchmarks, guarantees or transaction landing times.
The exact run is saved in [MEMES-LATENCY.json](./MEMES-LATENCY.json).

| Operation | Observed wall time |
| --- | ---: |
| GeckoTerminal trending pools, cold application cache | 120 ms |
| Trending HTTP route, application cache | 2 ms |
| GeckoTerminal new pools, cold application cache | 115 ms |
| New-pools HTTP route, application cache | 0 ms rounded |
| GeckoTerminal WIF token market | 335 ms |
| RugCheck WIF report | 1,109 ms |
| Combined on-chain safety and provider evidence | 3,411 ms |
| Pump global and fee configuration reads | 264 ms |

OHLCV and automatic active-curve candidate discovery returned **HTTP 429** in
this final run. Their response/error time is not a successful data latency.
An earlier actual OHLCV request passed at 475 ms; this is an earlier observation,
not a replacement for the final run's BLOCKED result. Public RPCs refused the
largest-account read, so safety returned null concentration and an Unknown badge.
The combined safety time includes that unavailable evidence; it does not prove
that every safety input was obtained.

**Time-to-landed: unmeasured, zero transactions submitted.** p50 and p95 remain
null. Missing Jupiter credentials and a funded public test wallet block trade
build/simulation timing. The live suite never signs or broadcasts. User trades
return step 1's actual `timeToLandedMs`; `/memes/latency` aggregates only actual
confirmed sender receipts for the authenticated wallet (last 1,000 samples in
the current process). Its timer runs from first broadcast to observed confirmed
status, excluding quote building and wallet approval. No synthetic receipt,
fake fill, zero-latency trade or performance target is reported as measured.
