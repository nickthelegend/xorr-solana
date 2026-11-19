import Image from "next/image";

type Venue = { logo?: string; name: string; note: string; status?: "read" };

/**
 * The venues XORR reaches, grouped by market, with their status from docs/v2/VENUES.md (recheck 2026-11-13) and
 * docs/v2/PREDICT-VENUES.md. A venue XORR can only read is labelled as such.
 */
const GROUPS: { title: string; venues: Venue[] }[] = [
  {
    title: "Stocks",
    venues: [
      { logo: "xstocks", name: "xStocks", note: "Tokenized US stocks" },
      { logo: "backed", name: "Backed", note: "xStocks issuer" },
      { logo: "jupiter", name: "Jupiter", note: "Swap routing" },
      { logo: "meteora", name: "Meteora", note: "Pre-IPO token pools" },
    ],
  },
  {
    title: "Perps",
    venues: [
      { logo: "phoenix", name: "Phoenix", note: "Order book, about 109 markets" },
      { logo: "jupperps", name: "Jupiter Perps", note: "SOL, ETH, BTC" },
      { logo: "pacifica", name: "Pacifica", note: "Signed orders" },
      { logo: "velocity", name: "Velocity", note: "Drift's relaunch" },
      { logo: "bullet", name: "Bullet", note: "Invite-only access" },
      { logo: "bulk", name: "Bulk", note: "Signed orders" },
      { logo: "gmtrade", name: "GMTrade", note: "GMX on Solana" },
      { logo: "adrena", name: "Adrena", note: "Positions only: winding down", status: "read" },
    ],
  },
  {
    title: "Predictions",
    venues: [
      { name: "pm-AMM", note: "XORR Markets run on it" },
      { logo: "jupiter", name: "Jupiter Prediction", note: "Polymarket and Kalshi" },
      { logo: "triad", name: "Triad", note: "Order book" },
      { logo: "world", name: "World", note: "Markets and positions", status: "read" },
    ],
  },
  {
    title: "Memes, prices and rails",
    venues: [
      { logo: "pumpfun", name: "Pump.fun", note: "Bonding curves" },
      { logo: "pumpswap", name: "PumpSwap", note: "After migration" },
      { logo: "geckoterminal", name: "GeckoTerminal", note: "Trending and new pools" },
      { logo: "pyth", name: "Pyth", note: "Independent price marks" },
      { logo: "circle", name: "USDC", note: "Settlement" },
      { logo: "solana", name: "Solana", note: "Every trade, one chain" },
    ],
  },
];

function Group({ g, wide = false }: { g: (typeof GROUPS)[number]; wide?: boolean }) {
  return (
    <div>
      <h3 className="text-[13px] font-semibold uppercase tracking-[0.14em] text-ink/45">{g.title}</h3>
      <ul className={`mt-3 grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 ${wide ? "lg:grid-cols-3" : ""}`}>
        {g.venues.map((v) => (
          <li key={`${g.title}-${v.name}`} className="flex min-w-0 items-center gap-3 rounded-[18px] bg-black/45 p-3">
            {v.logo ? (
              <Image src={`/logos/${v.logo}.png`} alt="" width={64} height={64} className="size-10 shrink-0 rounded-full" />
            ) : (
              <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-[11px] font-bold tracking-tight text-accent-ink">
                pm
              </span>
            )}
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-x-2 text-[14.5px] font-semibold text-ink">
                {v.name}
                {v.status === "read" ? (
                  <span className="rounded-full bg-raise px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink/60">Read-only</span>
                ) : null}
              </span>
              <span className="block truncate text-[12.5px] text-ink/45">{v.note}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function VenueWall() {
  return (
    <section id="venues" aria-labelledby="venues-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-6 sm:px-6 lg:px-8">
      <div className="rounded-[40px] bg-panel p-6 sm:p-10 lg:p-14">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <h2 id="venues-title" className="max-w-xl text-balance text-[clamp(1.6rem,3vw,2.4rem)] font-semibold leading-[1.05] tracking-[-0.04em] text-ink">
            The venues behind the one order sheet
          </h2>
          <p className="max-w-md text-[14.5px] leading-[1.6] text-ink/55">
            Each checked live on Solana mainnet, with its source in the repo. Venues that have shut down, left Solana or
            never opened are not here.
          </p>
        </div>
        <div className="mt-10 grid gap-8 lg:grid-cols-2">
          <Group g={GROUPS[1]} />
          <div className="grid content-start gap-8">
            <Group g={GROUPS[0]} />
            <Group g={GROUPS[2]} />
          </div>
        </div>
        <div className="mt-8">
          <Group g={GROUPS[3]} wide />
        </div>
      </div>
    </section>
  );
}
