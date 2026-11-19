import Image from "next/image";
import { Art } from "@/components/ui/Art";
import { ButtonLink } from "@/components/ui/Button";
import { SectionHead } from "@/components/ui/SectionHead";
import { LiveVerify } from "@/components/live/LiveVerify";
import { TopStrategies } from "@/components/live/TopStrategies";
import { LuckCurve } from "@/components/strategies/LuckCurve";

/** The three verdicts in plain words; the exact thresholds are on /strategies (docs/v2/STRATEGY-MARKET.md §2). */
const VERDICTS = [
  { src: "/art/icons/verdict-robust.png", name: "Robust", line: "Holds up after the luck check." },
  { src: "/art/icons/verdict-fragile.png", name: "Fragile", line: "Promising. Not proven yet." },
  { src: "/art/icons/verdict-luck.png", name: "Likely luck", line: "Probably chance. Be careful." },
];

const PILLARS = [
  { art: "/art/strategy-candles.webp", title: "A live record", body: "Counted from the day it listed. No backfilling." },
  { art: "/art/luck-dice.webp", title: "A luck score", body: "Tried dozens of versions and kept the best? The score knows." },
  { art: "/art/scenes/l-receipts.webp", title: "Proof on Solana", body: "The record is fingerprinted on-chain. Edits show." },
];

/** 03: copy strategies, with receipts. Facts from docs/v2/STRATEGY-MARKET.md. */
export function StrategiesSection() {
  return (
    <section id="strategies" aria-labelledby="strategies-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-24 sm:px-6 lg:px-8 lg:pt-32">
      <div className="grid items-end gap-8 lg:grid-cols-[1.2fr_0.8fr]">
        <SectionHead index="03" label="Copy strategies" id="strategies-title" title={<>Receipts, not screenshots.</>}>
          Copy strategies with a real track record, a luck check, and proof nobody edited it.
        </SectionHead>
        <div className="flex lg:justify-end" data-reveal>
          <ButtonLink href="/strategies" tone="ghost" arrow>
            See every live strategy
          </ButtonLink>
        </div>
      </div>

      <ul data-reveal className="mt-12 grid gap-4 md:grid-cols-3">
        {PILLARS.map((p, i) => (
          <li key={p.title} className="lift relative overflow-hidden rounded-[28px] bg-panel p-6 sm:p-7">
            <Art src={p.art} size={p.art.includes("scenes") ? 720 : 400} sizes="140px" className="w-[110px]" delay={i * 0.7} />
            <h3 className="mt-5 text-[20px] font-semibold tracking-[-0.03em] text-ink">{p.title}</h3>
            <p className="mt-1.5 text-[15px] leading-[1.55] text-ink/60">{p.body}</p>
          </li>
        ))}
      </ul>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        <div data-reveal className="min-w-0 rounded-[28px] bg-panel p-6 sm:p-8">
          <h3 className="text-[20px] font-semibold tracking-[-0.03em] text-ink">The luck score, in one line</h3>
          <p className="mt-1.5 text-[15px] leading-[1.55] text-ink/60">The more versions someone tries, the higher the bar they have to clear.</p>
          <div className="mt-6">
            <LuckCurve id="home-luck" />
          </div>
          <ul className="mt-6 grid gap-2 sm:grid-cols-3">
            {VERDICTS.map((v) => (
              <li key={v.name} className="flex items-center gap-3 rounded-[18px] bg-black/40 p-3">
                <Image src={v.src} alt="" width={120} height={120} className="size-10 shrink-0" />
                <span className="min-w-0">
                  <span className="block text-[14.5px] font-semibold text-ink">{v.name}</span>
                  <span className="block text-[12.5px] leading-snug text-ink/50">{v.line}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div data-reveal data-reveal-delay="120" className="relative min-w-0 overflow-hidden rounded-[28px] bg-panel p-6 sm:p-8">
          <h3 className="text-[20px] font-semibold tracking-[-0.03em] text-ink">Check one yourself</h3>
          <p className="mt-1.5 text-[15px] leading-[1.55] text-ink/60">Every signal is chained to the last, and the chain is stamped on Solana.</p>
          <ol className="mt-6 grid gap-2">
            {["Listed, rules sealed", "Each entry and exit added", "Fingerprint stamped on Solana"].map((step, i) => (
              <li key={step} className="flex items-center gap-3 rounded-[16px] bg-black/40 p-3.5 text-[14.5px] font-medium text-ink/80">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent/15 text-[12px] font-semibold tabular-nums text-accent">{i + 1}</span>
                {step}
              </li>
            ))}
          </ol>
          <LiveVerify />
          <Art src="/art/scenes/filled.webp" size={560} sizes="160px" className="pointer-events-none absolute -bottom-4 -right-2 hidden w-[150px] opacity-90 lg:block" drift="slow" />
        </div>
      </div>

      <div data-reveal className="mt-4 rounded-[28px] bg-panel p-6 sm:p-8">
        <TopStrategies limit={3} grid="grid grid-cols-1 gap-2 lg:grid-cols-3" />
      </div>
    </section>
  );
}
