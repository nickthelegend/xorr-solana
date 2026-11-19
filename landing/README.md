# xorr.finance

XORR's marketing site: a Next.js app (App Router, Tailwind 4, Inter) in XORR's own theme — black ground, one lavender
accent (`#AB9FF2`, deep ink `#160F33` on it), green and red for numbers only — with the glass-lavender art from
`assets/art` and real screens from the iOS app.

## Pages

| Route | What it is |
| --- | --- |
| `/` | The agent first: hero, live strip and price ticker, agent, signed limits with a stop demo, strategies with receipts (live top listings and a live verify), crews, every market, venues, security, fees, iOS beta, FAQ |
| `/strategies` | Every live Strategy Market listing, each verifiable on demand, plus the luck benchmark explorer |
| `/how-it-works` | Sign-in to first agent trade in five steps |
| `/security` | What the agent can and can't do, who enforces each line, and what is not done yet |
| `/fees` | XORR's fee and each venue's costs, from `docs/v2/FEES.md` |
| `/hiring` | Open roles; applications go to Telegram |

## Live data

Every number on the site is either a fact from the repo's docs or a live read from the XORR executor's public routes,
made on this site's server (`src/lib/xorr-api.ts`, cached a minute) and relayed by `src/app/api/{live,tickers,strategies}`.
A read that fails shows a dash or a plain sentence saying so, never an old or invented number.

## Run it

```bash
npm install
npx next dev -p 8737
```

Environment: see `.env.example` (`NEXT_PUBLIC_APP_URL`, `XORR_API_URL`, `NEXT_PUBLIC_SITE_URL`, `DATABASE_URL`).
In development the web app and the executor default to `http://localhost:8736` and `http://localhost:8732`.

Art generated with ChatGPT.
