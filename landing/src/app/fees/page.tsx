import type { Metadata } from "next";
import Image from "next/image";
import { PageHero } from "@/components/site/PageHero";
import { OpenXorr } from "@/components/ui/Button";
import { FEE_HEADLINES } from "@/lib/fees";

export const metadata: Metadata = {
  title: "Fees",
  description:
    "XORR's fees, venue by venue: 0.5% on Jupiter swaps when the referral is set (Jupiter keeps 20% of it), 0% XORR fee on perps, predictions and Pump.fun bonding curves, and every venue and network cost shown on the order before you confirm.",
  alternates: { canonical: "/fees" },
};

/** Every row is from docs/v2/FEES.md (steps 1–9) and docs/v2/STRATEGY-MARKET.md §4. */
const ROWS: { market: string; logo: string; xorr: string; venue: string }[] = [
  {
    market: "Stocks (xStocks through Jupiter)",
    logo: "xstocks",
    xorr: "0.5% when XORR's Jupiter referral account is set; 0% and said so when it is not",
    venue: "Pool fees, price impact and slippage, from the live Jupiter quote",
  },
  {
    market: "Memes through Jupiter",
    logo: "jupiter",
    xorr: "0.5% on the same terms as stocks",
    venue: "Jupiter's route and pool fees",
  },
  {
    market: "Memes on Pump.fun bonding curves",
    logo: "pumpfun",
    xorr: "0%",
    venue: "Pump's protocol and creator fees, included in the quoted output",
  },
  {
    market: "Perps on Phoenix, Jupiter Perps, Pacifica, Velocity, Bullet, Bulk and GMTrade",
    logo: "phoenix",
    xorr: "0%",
    venue: "Each venue's maker and taker fees, funding and borrow, read live from the venue",
  },
  {
    market: "Predictions on Jupiter Prediction",
    logo: "jupiter",
    xorr: "0%",
    venue: "Jupiter's protocol and venue fees as quoted; no fee to claim a payout",
  },
  {
    market: "Predictions on the pm-AMM",
    logo: "",
    xorr: "0%",
    venue: "2% on the USDC leg: 1% to the protocol DAO and 1% to the market's creator; no fee to redeem",
  },
  {
    market: "Copying a strategy",
    logo: "",
    xorr: "None",
    venue: "The author's price: a monthly USDC fee or a share of profit above the high-water mark, settled only when you sign the transfer",
  },
];

const NETWORK = [
  { title: "Priority fee", body: "From the 75th percentile of recent fees on the accounts a trade writes, capped at 1,000,000 lamports." },
  { title: "Sender tip", body: "5,000 lamports when a trade goes out through Helius Sender; plain RPC otherwise. Shown on the receipt." },
  { title: "Compute", body: "The limit comes from simulating the exact transaction, plus 20% headroom." },
];

export default function Fees() {
  return (
    <main>
      <PageHero label="Fees" art="/art/scenes/deposit.webp" title={<>Every fee, before you confirm.</>} actions={<OpenXorr size="lg" />}>
        Every order sheet and every receipt carries a fee line. XORR&apos;s own fee applies to Jupiter swaps only; everything
        else is the venue&apos;s or the network&apos;s, shown as it is quoted.
      </PageHero>

      <section aria-label="Fee headlines" className="mx-auto mt-12 max-w-7xl px-4 sm:px-6 lg:px-8">
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FEE_HEADLINES.map((f) => (
            <li key={f.label} className="flex flex-col rounded-[28px] bg-panel p-6">
              <span className={`text-[clamp(2.6rem,5vw,3.6rem)] font-semibold leading-none tracking-[-0.05em] tabular-nums ${f.accent ? "text-accent" : "text-ink"}`}>
                {f.value}
              </span>
              <span className="mt-4 text-[15.5px] font-semibold text-ink">{f.label}</span>
              <span className="mt-1.5 text-[13.5px] leading-[1.55] text-ink/55">{f.note}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="table-title" className="mx-auto mt-24 max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 id="table-title" className="text-[clamp(1.8rem,3.6vw,2.8rem)] font-semibold tracking-[-0.045em] text-ink">
          Market by market
        </h2>
        <div className="mt-8 overflow-hidden rounded-[28px] bg-panel">
          <table className="w-full border-collapse text-left">
            <caption className="sr-only">XORR&apos;s fee and the venue&apos;s costs for each kind of market</caption>
            <thead className="hidden md:table-header-group">
              <tr className="text-[12.5px] font-semibold uppercase tracking-[0.1em] text-ink/40">
                <th scope="col" className="px-6 py-4 font-semibold">Market</th>
                <th scope="col" className="px-6 py-4 font-semibold">XORR fee</th>
                <th scope="col" className="px-6 py-4 font-semibold">Venue and other costs</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.market} className="block border-t border-white/[0.06] px-5 py-5 first:border-t-0 md:table-row md:p-0 md:first:border-t">
                  <th scope="row" className="block text-[15.5px] font-semibold text-ink md:table-cell md:w-[34%] md:px-6 md:py-5 md:align-top">
                    <span className="flex items-center gap-3">
                      {r.logo ? (
                        <Image src={`/logos/${r.logo}.png`} alt="" width={64} height={64} className="size-8 shrink-0 rounded-full" />
                      ) : (
                        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-[10px] font-bold text-accent-ink">
                          {r.market.startsWith("Copying") ? "★" : "pm"}
                        </span>
                      )}
                      {r.market}
                    </span>
                  </th>
                  <td className="mt-3 block text-[15px] font-semibold text-accent md:mt-0 md:table-cell md:w-[26%] md:px-6 md:py-5 md:align-top">
                    <span className="mr-2 text-[12px] font-semibold uppercase tracking-[0.1em] text-ink/40 md:hidden">XORR</span>
                    {r.xorr}
                  </td>
                  <td className="mt-1.5 block text-[14.5px] leading-[1.6] text-ink/60 md:mt-0 md:table-cell md:px-6 md:py-5 md:align-top">{r.venue}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-[13.5px] leading-[1.6] text-ink/45">
          A 0% XORR fee never means a free trade: venue, pool and network costs still apply and are on the order sheet. Where
          a venue offers a builder or referral fee, XORR has not switched one on, and none is charged.
        </p>
      </section>

      <section aria-labelledby="net-title" className="mx-auto mt-24 max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 id="net-title" className="text-[clamp(1.8rem,3.6vw,2.8rem)] font-semibold tracking-[-0.045em] text-ink">
          The Solana side of a trade
        </h2>
        <ul className="mt-8 grid gap-3 md:grid-cols-3">
          {NETWORK.map((n) => (
            <li key={n.title} className="rounded-[28px] bg-panel p-6 sm:p-7">
              <h3 className="text-[17px] font-semibold text-ink">{n.title}</h3>
              <p className="mt-2 text-[14.5px] leading-[1.6] text-ink/60">{n.body}</p>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-[13.5px] leading-[1.6] text-ink/45">
          Base network fees and account rent are additional. A receipt records the fee line, the compute used, the priority
          cost, the tip and the measured time to land.
        </p>
      </section>
    </main>
  );
}
