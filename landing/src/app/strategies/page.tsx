import type { Metadata } from "next";
import Image from "next/image";
import { PageHero } from "@/components/site/PageHero";
import { OpenXorr } from "@/components/ui/Button";
import { Phone } from "@/components/ui/Phone";
import { LuckExplorer } from "@/components/strategies/LuckExplorer";
import { StrategyBoard } from "@/components/strategies/StrategyBoard";

export const metadata: Metadata = {
  title: "Strategies with receipts",
  description:
    "Copy trading strategies that carry a forward record since listing, a luck score that deflates the Sharpe for every variant tried, and a hash-chained record anchored on Solana. Live listings from the XORR Strategy Market, each verifiable from this page.",
  alternates: { canonical: "/strategies" },
};

/** The life of a listing, from docs/v2/STRATEGY-MARKET.md §1–4. */
const LIFE = [
  {
    icon: "/art/icons/chat.png",
    title: "Describe it in words",
    body: "The agent turns an idea into rules: up to five entry conditions on closed bars, a side, a size, leverage on perps, and at least one exit. Nothing it writes is executed; it is a draft.",
  },
  {
    icon: "/art/icons/pulse.png",
    title: "Backtest on real candles",
    body: "xStocks from their deepest GeckoTerminal pool, SOL from CoinGecko and GeckoTerminal, perps from Phoenix's own candles and hourly funding. Fees, slippage, funding and liquidation are charged on every fill.",
  },
  {
    icon: "/art/icons/gauge.png",
    title: "Score the luck",
    body: "A walk-forward split tunes on the first 70% of bars and tests on the last 30%, and the Deflated Sharpe counts every variant tried in the strategy's whole lineage.",
  },
  {
    icon: "/art/icons/lock.png",
    title: "List it, sealed",
    body: "Rules stay private by default; a sha256 commitment to them is the first signal, so the author can reveal them later and anyone can check. Listed rules are fixed: a change is a fork.",
  },
  {
    icon: "/art/icons/document.png",
    title: "Prove it forward",
    body: "From the first bar that closes after listing, entries and exits are priced from the source that would fill them and appended to the hash chain, whose head goes to Solana as an SPL Memo.",
  },
  {
    icon: "/art/icons/gem.png",
    title: "Sell it, or hire one",
    body: "Authors charge a monthly USDC price or a share of profit. Subscribers set a budget and limits; agents can hire listings that meet their criteria, inside a monthly signal budget.",
  },
];

export default function Strategies() {
  return (
    <main>
      <PageHero
        label="Strategy Market"
        art="/art/scenes/strategy-market.webp"
        title={<>Copy strategies with receipts, not screenshots.</>}
        actions={<OpenXorr size="lg" label="Browse in XORR" />}
      >
        A leaderboard of backtests mostly rewards overfitting. A XORR listing sells on two things that can&apos;t be faked:
        an honest luck score, and a forward record that can&apos;t be edited after the fact.
      </PageHero>

      <section aria-labelledby="board-title" className="mx-auto mt-14 max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 id="board-title" className="text-[clamp(1.8rem,3.6vw,2.8rem)] font-semibold tracking-[-0.045em] text-ink">
          Listed right now
        </h2>
        <p className="mt-3 max-w-2xl text-[15.5px] leading-[1.6] text-ink/60">
          Every number below is read from the Strategy Market as you look. Press verify on any listing and its record is
          recomputed from genesis and checked against its anchors on Solana.
        </p>
        <div className="mt-8">
          <StrategyBoard />
        </div>
        <p className="mt-4 text-[13px] text-ink/40">Past results, backtests included, say nothing about tomorrow.</p>
      </section>

      <section aria-label="Luck benchmark" className="mx-auto mt-28 max-w-7xl px-4 sm:px-6 lg:px-8">
        <LuckExplorer />
      </section>

      <section aria-labelledby="life-title" className="mx-auto mt-28 max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-[1.3fr_0.7fr] lg:items-center">
          <div>
            <h2 id="life-title" className="text-balance text-[clamp(1.8rem,3.6vw,2.8rem)] font-semibold tracking-[-0.045em] text-ink">
              The life of a listing
            </h2>
            <ol className="mt-8 grid gap-3 sm:grid-cols-2">
              {LIFE.map((l, i) => (
                <li key={l.title} className="rounded-[24px] bg-panel p-5 sm:p-6">
                  <div className="flex items-center justify-between">
                    <Image src={l.icon} alt="" width={120} height={120} className="size-11" />
                    <span className="text-[13px] font-semibold tabular-nums text-ink/30">{String(i + 1).padStart(2, "0")}</span>
                  </div>
                  <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.02em] text-ink">{l.title}</h3>
                  <p className="mt-2 text-[14px] leading-[1.6] text-ink/60">{l.body}</p>
                </li>
              ))}
            </ol>
          </div>
          <div className="relative mx-auto flex w-full max-w-[320px] flex-col items-center">
            <div aria-hidden className="absolute left-1/2 top-1/3 size-72 -translate-x-1/2 rounded-full bg-accent/20 blur-[90px]" />
            <Phone
              src="/screens/09-strategy.webp"
              alt="A strategy in the XORR app: its forward return since listing, deflated Sharpe with a Fragile verdict, closed trades, the forward and backtest chart, and a Subscribe button priced at 20% of profit."
              sizes="300px"
              className="relative w-full max-w-[300px]"
            />
            <p className="mt-4 text-center text-[13px] text-ink/45">A listing in the iOS app.</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="honest-title" className="mx-auto mt-28 max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-[32px] bg-panel p-6 sm:p-10">
          <h2 id="honest-title" className="text-[clamp(1.5rem,3vw,2.2rem)] font-semibold tracking-[-0.04em] text-ink">What the record does not promise</h2>
          <ul className="mt-5 grid gap-3 text-[14.5px] leading-[1.6] text-ink/65 md:grid-cols-2">
            <li className="rounded-[18px] bg-black/40 p-4">
              Forward stats are paper equity from the chain&apos;s signals, starting at 10,000 USDC on the first listing day, not
              anyone&apos;s fills.
            </li>
            <li className="rounded-[18px] bg-black/40 p-4">
              Anchors are published on the executor&apos;s own Solana cluster on a cadence, by default hourly. On mainnet each
              anchor is a paid transaction and is switched on per deployment.
            </li>
            <li className="rounded-[18px] bg-black/40 p-4">
              Perps strategies use Phoenix only, the one venue that publishes candle and funding history, so a backtest and its
              forward record read the same prices.
            </li>
            <li className="rounded-[18px] bg-black/40 p-4">
              Auto-execution of a subscribed strategy is off unless you switch it on, covers spot signals only, and goes
              through the same limits as every other agent trade.
            </li>
          </ul>
        </div>
      </section>
    </main>
  );
}
