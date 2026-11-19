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
    title: "Describe it",
    body: "Tell the agent your idea in words. It writes the rules as a draft.",
  },
  {
    icon: "/art/icons/pulse.png",
    title: "Test it",
    body: "Backtest on real prices, with fees, slippage and funding charged.",
  },
  {
    icon: "/art/icons/gauge.png",
    title: "Luck-check it",
    body: "Tuned on 70% of the data, tested on the other 30%. Every version tried raises the bar.",
  },
  {
    icon: "/art/icons/lock.png",
    title: "List it",
    body: "Rules stay private and locked. A change becomes a new strategy.",
  },
  {
    icon: "/art/icons/document.png",
    title: "Prove it",
    body: "From then on, every trade is chained and stamped on Solana.",
  },
  {
    icon: "/art/icons/gem.png",
    title: "Earn from it",
    body: "Charge monthly or a share of profit. Agents can hire it too.",
  },
];

export default function Strategies() {
  return (
    <main>
      <PageHero
        label="Strategy Market"
        art="/art/scenes/strategy-market.webp"
        title={<>Copy strategies with receipts.</>}
        actions={<OpenXorr size="lg" label="Browse in XORR" />}
      >
        Every strategy shows its live record, a luck score, and proof nobody edited it.
      </PageHero>

      <section aria-labelledby="board-title" className="mx-auto mt-14 max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 id="board-title" className="text-[clamp(1.8rem,3.6vw,2.8rem)] font-semibold tracking-[-0.045em] text-ink">
          Listed right now
        </h2>
        <p className="mt-3 max-w-2xl text-[16px] leading-[1.6] text-ink/60">Live numbers. Tap Verify to check any record yourself. Skill score is the record after counting every version tried.</p>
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
              alt="A strategy in the XORR app: its live return since listing, skill score with a Fragile verdict, closed trades, the forward and backtest chart, and a Subscribe button priced at 20% of profit."
              sizes="300px"
              className="relative w-full max-w-[300px]"
            />
            <p className="mt-4 text-center text-[13px] text-ink/45">A listing in the iOS app.</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="honest-title" className="mx-auto mt-28 max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-[32px] bg-panel p-6 sm:p-10">
          <h2 id="honest-title" className="text-[clamp(1.5rem,3vw,2.2rem)] font-semibold tracking-[-0.04em] text-ink">The fine print</h2>
          <ul className="mt-5 grid gap-3 text-[14.5px] leading-[1.6] text-ink/65 md:grid-cols-2">
            <li className="rounded-[18px] bg-black/40 p-4">
              Live returns are paper results from the strategy&apos;s own signals, not anyone&apos;s actual fills.
            </li>
            <li className="rounded-[18px] bg-black/40 p-4">
              Stamps go on Solana about hourly. On mainnet each one is a paid transaction, switched on per deployment.
            </li>
            <li className="rounded-[18px] bg-black/40 p-4">
              Perps strategies use Phoenix prices only, so the backtest and the live record match.
            </li>
            <li className="rounded-[18px] bg-black/40 p-4">
              Auto-trading a strategy is off until you turn it on, and it still obeys your limits.
            </li>
          </ul>
        </div>
      </section>
    </main>
  );
}
