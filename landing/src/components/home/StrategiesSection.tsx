import Image from "next/image";
import { Art } from "@/components/ui/Art";
import { ButtonLink } from "@/components/ui/Button";
import { SectionHead } from "@/components/ui/SectionHead";
import { LiveVerify } from "@/components/live/LiveVerify";
import { TopStrategies } from "@/components/live/TopStrategies";

/** Verdict thresholds, exactly as docs/v2/STRATEGY-MARKET.md §2 (`THRESHOLDS`, tested in luck.test.ts). */
const VERDICTS = [
  { src: "/art/icons/verdict-robust.png", name: "Robust", rule: "Deflated Sharpe at least 0.95, a positive out-of-sample return, and 10 or more closed trades." },
  { src: "/art/icons/verdict-fragile.png", name: "Fragile", rule: "Everything between the two: promising, not yet proven." },
  { src: "/art/icons/verdict-luck.png", name: "Likely luck", rule: "Deflated Sharpe under 0.50, or fewer than 5 trades, or a losing out-of-sample run with a deflated Sharpe under 0.80." },
];

/** The chain a listing keeps, signal by signal (server/src/strategy-market/chain.ts, anchor.ts). */
const CHAIN = [
  { kind: "genesis", line: 'sha256("xorr-strategy-market:genesis:" + id)' },
  { kind: "listed", line: "rules commitment, price, backtest and luck at listing" },
  { kind: "entry", line: "live price and its source, side, size, leverage, bar" },
  { kind: "exit", line: "gross, fee, funding and net return on margin" },
];

const PILLARS = [
  {
    art: "/art/strategy-candles.webp",
    title: "A forward record",
    body: "It starts with the first bar that closes after listing, priced from the source that would fill the trade. A backtest is shown beside it, never instead of it.",
  },
  {
    art: "/art/luck-dice.webp",
    title: "A luck score",
    body: "The Deflated Sharpe Ratio counts every variant the author tried: each compose, backtest and fork. Tune 27 versions and post the best, and the score knows.",
  },
  {
    art: "/art/verified.webp",
    title: "Proof on Solana",
    body: "Each signal is hashed onto the one before it, and the head is published as an SPL Memo. Rewrite the past and it stops matching the chain.",
  },
];

/** 03: copy strategies, with the receipts explained. Facts from docs/v2/STRATEGY-MARKET.md. */
export function StrategiesSection() {
  return (
    <section id="strategies" aria-labelledby="strategies-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-28 sm:px-6 lg:px-8 lg:pt-40">
      <div className="grid items-end gap-8 lg:grid-cols-[1.2fr_0.8fr]">
        <SectionHead index="03" label="Copy strategies" id="strategies-title" title={<>Receipts, not screenshots.</>}>
          Anyone can post a backtest. A XORR strategy carries what a screenshot can&apos;t: a forward record since the day it
          listed, a luck score that discounts every variant its author tried, and a proof on Solana that the record was never
          edited. Copy one, or let your agent hire it.
        </SectionHead>
        <div className="flex lg:justify-end">
          <ButtonLink href="/strategies" tone="ghost" arrow>
            See every live strategy
          </ButtonLink>
        </div>
      </div>

      <ul className="mt-12 grid gap-4 md:grid-cols-3">
        {PILLARS.map((p, i) => (
          <li key={p.title} className="relative overflow-hidden rounded-[28px] bg-panel p-6 sm:p-7">
            <Art src={p.art} size={400} sizes="140px" className="w-[120px]" delay={i * 0.7} />
            <h3 className="mt-5 text-[20px] font-semibold tracking-[-0.03em] text-ink">{p.title}</h3>
            <p className="mt-2 text-[14.5px] leading-[1.6] text-ink/60">{p.body}</p>
          </li>
        ))}
      </ul>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 rounded-[28px] bg-panel p-6 sm:p-8">
          <h3 className="text-[20px] font-semibold tracking-[-0.03em] text-ink">Three verdicts, one rule each</h3>
          <p className="mt-2 text-[14.5px] leading-[1.6] text-ink/55">
            Every listing gets one, recomputed with the variant count at the moment it lists. The thresholds are fixed in code
            and tested.
          </p>
          <ul className="mt-6 grid gap-3">
            {VERDICTS.map((v) => (
              <li key={v.name} className="flex items-start gap-4 rounded-[20px] bg-black/40 p-4">
                <Image src={v.src} alt="" width={120} height={120} className="size-12 shrink-0" />
                <span>
                  <span className="block text-[15.5px] font-semibold text-ink">{v.name}</span>
                  <span className="mt-0.5 block text-[14px] leading-[1.55] text-ink/55">{v.rule}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative min-w-0 overflow-hidden rounded-[28px] bg-panel p-6 sm:p-8">
            <h3 className="text-[20px] font-semibold tracking-[-0.03em] text-ink">How the record is sealed</h3>
            <ol className="mt-5 grid gap-2">
              {CHAIN.map((c, i) => (
                <li key={c.kind} className="flex items-start gap-3">
                  <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-accent/15 text-[12px] font-semibold tabular-nums text-accent">
                    {i}
                  </span>
                  <span className="min-w-0">
                    <span className="text-[14.5px] font-semibold text-ink">{c.kind}</span>{" "}
                    <span className="font-mono text-[12.5px] text-ink/50 [overflow-wrap:anywhere]">{c.line}</span>
                  </span>
                </li>
              ))}
            </ol>
            <p className="mt-5 rounded-[16px] bg-black/50 p-4 font-mono text-[12.5px] leading-relaxed text-ink/70 [overflow-wrap:anywhere]">
              <span className="text-ink/40">hash = </span>sha256(canonicalJSON([prevHash, body]))
              <br />
              <span className="text-ink/40">memo = </span>xorr-strategy-market:v1:&lt;id&gt;:&lt;seq&gt;:&lt;head&gt;
            </p>
            <p className="mt-4 text-[13.5px] leading-[1.6] text-ink/50">
              Anyone can call the public verifier: it recomputes the chain from genesis and reads the latest anchors back from
              Solana. A missing anchor is never called a mismatch, and one mismatch fails the check.
            </p>
            <LiveVerify />
        </div>
      </div>
      <div className="mt-4 rounded-[28px] bg-panel p-6 sm:p-8">
        <TopStrategies limit={3} grid="grid grid-cols-1 gap-2 lg:grid-cols-3" />
      </div>
    </section>
  );
}
