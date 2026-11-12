# Load test: 321 beta testers at once

The run is real, and these numbers come straight from the script's output
(`server/scripts/loadtest.ts --json`). Nothing has been rounded except to the millisecond.

## Setup

| | |
| --- | --- |
| Date | 2026-11-13 00:53 IST (2026-11-12 19:23 UTC), commit `8e74972` + this change |
| Machine | Mac mini (Mac16,10), Apple M4, 10 cores, 16 GB RAM, macOS 26.5.1. The load generator, both servers, Postgres and the validator all ran on the same machine |
| Memory state | Heavily swapped: 9.9–10.9 GB of 11.2 GB swap in use, other sessions running (Metro, a second server, a Solana validator) |
| Runtime | Node 26.5.0 (production image: Node 24), tsx 4.23.13 |
| Database | Local Postgres 16.15 (Homebrew), a dedicated `xorr_v2_loadtest` database, `PG_POOL_MAX` 10 per process |
| Chain | `solana-localnet`: local `solana-test-validator` (Agave 3.1.11) on 8899, up for the whole run |
| Servers | `:8740` `XORR_ROLE=all` (HTTP + scheduler, held the leader lock) and `:8741` `XORR_ROLE=api`, both with `XORR_BETA_GATE=1` |
| Routing | The script round-robins every request over both (`--targets`), the way a load balancer does. No Caddy in between |
| Users | 321, each with its own dev-session identity `xorr-dev.<address>`, a seeded wallet row and a beta seat. 17 crews (20 per crew, one owner each), 25 % with a crew chat open |

```bash
XORR_CHAIN=solana-localnet npx tsx scripts/loadtest.ts \
  --targets http://localhost:8740,http://localhost:8741 \
  --users 321 --duration 120 --ramp 30 \
  --seed-db postgres://$USER@localhost:5432/xorr_v2_loadtest
```

The traffic is what the app does on its own while it's open. The intervals were checked against the client today:
`/health` every 30 s, `/crews/feed` every 20 s, `/runs` every 15 s, `/agents/last-look` every 12 s, one screen every
~45 s, crew calls every 60 s and chat every 90 s. People with a chat open run the crew room's real loop
(`app/crew/[id]/index.tsx`): one plain read, then held reads (`wait=25`) back to back, with at least 1.5 s between
reads.

## Result: run `5c528c` (final)

**13,079 requests in 173 s (75.4 req/s), 0 errors (0.00 %). Every endpoint except held reads: p50 4 ms, p95 12 ms,
p99 55 ms.**

| Endpoint | Count | Errors | p50 ms | p95 ms | p99 ms | Max ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| GET /agents/last-look | 3607 | 0.00 % | 3 | 7 | 42 | 465 |
| GET /runs | 2878 | 0.00 % | 3 | 8 | 42 | 436 |
| GET /crews/feed | 2167 | 0.00 % | 5 | 11 | 65 | 458 |
| GET /health | 1448 | 0.00 % | 4 | 10 | 162 | 354 |
| GET /crews/:id/messages (held, `wait=25`) | 1410 | 0.00 % | 7746 | 25008 | 25024 | 25179 |
| POST /crews/:id/join | 304 | 0.00 % | 6 | 19 | 41 | 52 |
| POST /crews/:id/messages | 152 | 0.00 % | 6 | 42 | 155 | 506 |
| GET /crews/:id | 148 | 0.00 % | 3 | 10 | 21 | 253 |
| GET /positions | 147 | 0.00 % | 3 | 7 | 15 | 29 |
| GET /market/xstocks | 145 | 0.00 % | 2 | 84 | 126 | 148 |
| GET /crews/leaderboard | 140 | 0.00 % | 4 | 9 | 22 | 27 |
| GET /crews | 138 | 0.00 % | 3 | 12 | 22 | 38 |
| GET /catchup | 124 | 0.00 % | 3 | 6 | 17 | 29 |
| GET /wallet/balance | 121 | 0.00 % | 14 | 37 | 84 | 155 |
| GET /crews/:id/messages (plain) | 97 | 0.00 % | 5 | 13 | 30 | 30 |
| POST /crews/:id/messages (call) | 36 | 0.00 % | 5 | 23 | 57 | 57 |
| POST /crews | 17 | 0.00 % | 6 | 70 | 70 | 70 |

A held read is slow by design: it answers when someone posts or after 25 s. It is kept out of the overall percentiles
and the p95 gate. What matters for held reads is the next figure.

**Crew message, post to another person's screen:** 1,180 deliveries, p50 4 ms, p95 1,218 ms, p99 1,468 ms, max
1,515 ms. This is measured from the message's `createdAt` to a held read on either server returning it. Half arrive
within 4 ms, including across servers through `LISTEN`/`NOTIFY`. The tail is the client's own 1.5 s minimum between
reads (`MIN_TURN_MS`): a reader whose read had just answered waits up to 1.5 s before holding again. The maximum is
1.5 s plus a few ms. That is the app's spin guard, not the server.

**Server resources during the run:** each process used 3–9 % CPU, sampled every 5 s in the earlier diagnostic run, with one 68 % sample on
`:8740` during the ramp, when crews are created and the scheduler ticks.
RSS peaked at about 237 MB per process. Stall probes hit `/livez` on each server every 100 ms for the whole run, and the
worst answer was 56 ms.

## The other runs (for honesty)

| Run | When (UTC) | What happened |
| --- | --- | --- |
| `25f395` | 2026-11-12 19:15, same settings | 12,604 requests, **0 errors**, p50 3 ms, p95 12 ms, **p99 308 ms**, max 1.2 s on cheap reads, POST message p95 492 ms. Cheap reads hit ~1.2 s maxima at the same moments, and an idle stall probe afterwards saw nothing, so this was the host swapping (swap 9.2 of 10 GB) and not the server |
| diagnostic | 2026-11-12 19:17, 15 s ramp + 45 s hold | 5,184 requests, p99 44 ms. At the very end both servers got an external SIGTERM: another session restarted its own server by name pattern, and these two matched it. 68 held reads were cut (`fetch failed`), 1.31 %. Not a server fault. The servers drained and logged "stopped cleanly", which also exercised the drain path |

## What changed while testing

- `scripts/loadtest.ts` modelled the crew room as a poll every 3 s. The app has used 25 s held reads since
  2026-11-13. The script now runs the room's real loop, reports held reads on their own row, measures post-to-reader
  time, and seeds beta seats so it can run against `XORR_BETA_GATE=1`.
- **A bottleneck a local validator hides: `/health` called the RPC on every request.** The run made 1,448 `/health`
  calls in 173 s (8.4/s). At the app's 30 s heartbeat and 321 open phones, that's about 10.7/s steady, and each call
  made two RPC calls (`getSlot`, the fee payer's `getBalance`). That is about 21 RPC calls/s from health checks alone,
  twice Helius Free's 10 RPS, and the plan's 1M monthly credits would be gone in about 13 hours with everyone in the app (assuming 1 credit per call; Helius's per-method credit costs are unverified).
  The local validator has no limit, so the latencies above couldn't show it. Fixed after this run: `routes/ops.ts`
  now probes once per `HEALTH_CACHE_MS` (10 s) per process and shares the answer, concurrent callers included
  (`routes/health-cache.test.ts`). That's at most 0.2 RPC calls/s per copy, whatever the number of phones, plus the Pyth read that `market/pyth.ts` already caches for 60 s.
- CPU, memory and the database pool showed no bottleneck at this load. The other server change today
  (`HTTP_KEEPALIVE_TIMEOUT_MS`, 65 s) is for running behind a proxy (docs/INFRA.md). It doesn't affect these numbers,
  since the test talks to the servers directly.

## What this does not show

- No real network: phone to load balancer to server adds RTT and TLS. Expect the platform's latency on top of these
  numbers.
- No Caddy in the path (it isn't installed here), and no managed Postgres. A remote database adds a round trip to every
  query, and most routes make one to three.
- Trading was not exercised: no quotes, swaps or scheduled fills. Those are bounded by Jupiter, the RPC and the
  per-identity upstream limit, not by this server's CPU.
- 321 people all with the app open at once is the worst case for a beta of 321. Real concurrency will be a fraction.
