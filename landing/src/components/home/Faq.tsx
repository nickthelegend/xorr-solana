import Link from "next/link";
import { Art } from "@/components/ui/Art";
import type { ReactNode } from "react";

/** Answers from the repo's docs: README.md, docs/v2/FEES.md, STRATEGY-MARKET.md, PREDICT-VENUES.md and the app's own screens. */
export const FAQ: { q: string; a: ReactNode; text: string }[] = [
  {
    q: "Does XORR hold my money?",
    text: "No. Your wallet is yours and XORR never sees its key. The agent can only spend what you approve.",
    a: (
      <>
        No. Your wallet is yours and XORR never sees its key. The agent can only spend what you approve.{" "}
        <Link href="/security" className="font-semibold text-accent hover:underline">How that works</Link>.
      </>
    ),
  },
  {
    q: "How do I stop the agent?",
    text: "One tap. It cancels the agent's permission on Solana, and it works even if XORR's servers are down.",
    a: <>One tap. It cancels the agent&apos;s permission on Solana, and it works even if XORR&apos;s servers are down.</>,
  },
  {
    q: "What does it cost?",
    text: "0.5% on stock and meme swaps. 0% XORR fee on perps and predictions. Venue fees are shown before you confirm.",
    a: (
      <>
        0.5% on stock and meme swaps. 0% XORR fee on perps and predictions. Venue fees are shown before you confirm.{" "}
        <Link href="/fees" className="font-semibold text-accent hover:underline">All fees</Link>.
      </>
    ),
  },
  {
    q: "What is a luck score?",
    text: "It checks whether a strategy is good or just lucky. The more versions its author tried, the higher the bar it has to clear.",
    a: (
      <>
        It checks whether a strategy is good or just lucky. The more versions its author tried, the higher the bar it has to
        clear. <Link href="/strategies" className="font-semibold text-accent hover:underline">See it live</Link>.
      </>
    ),
  },
  {
    q: "Can a strategy's record be faked?",
    text: "Not quietly. Every signal is chained to the one before it and the chain is stamped on Solana, so an edit shows. Anyone can check.",
    a: <>Not quietly. Every signal is chained to the one before it and the chain is stamped on Solana, so an edit shows. Anyone can check.</>,
  },
  {
    q: "What can I trade?",
    text: "US stocks as tokens, perps, prediction markets and memecoins. All on Solana.",
    a: <>US stocks as tokens, perps, prediction markets and memecoins. All on Solana.</>,
  },
  {
    q: "Can I use it anywhere?",
    text: "Not everything. Tokenized stocks are not for US persons, and some prediction venues block certain countries. The app tells you first.",
    a: <>Not everything. Tokenized stocks are not for US persons, and some prediction venues block certain countries. The app tells you first.</>,
  },
  {
    q: "Is there an iPhone app?",
    text: "Yes, in private beta. Join the list on this page to get in line. The web app is open now.",
    a: (
      <>
        Yes, in private beta. <a href="#ios-beta" className="font-semibold text-accent hover:underline">Join the list</a> to
        get in line. The web app is open now.
      </>
    ),
  },
];

export function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-24 sm:px-6 lg:px-8 lg:pt-32">
      <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-accent">FAQ</p>
          <h2 id="faq-title" className="mt-4 text-balance text-[clamp(2rem,4.6vw,3.6rem)] font-semibold leading-[1.02] tracking-[-0.045em] text-ink">
            Questions? Quick answers.
          </h2>
          <Art src="/art/scenes/help.webp" size={720} sizes="260px" className="mt-8 hidden w-[240px] lg:block" drift="slow" />
        </div>
        <div className="grid gap-2">
          {FAQ.map((f) => (
            <details key={f.q} className="group rounded-[22px] bg-panel open:bg-[#141318]">
              <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 rounded-[22px] px-5 py-4 text-[16.5px] font-semibold tracking-[-0.01em] text-ink sm:px-6 [&::-webkit-details-marker]:hidden">
                {f.q}
                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-raise text-ink/70 transition-transform duration-300 group-open:rotate-45">
                  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </span>
              </summary>
              <div className="px-5 pb-5 text-[15px] leading-[1.65] text-ink/62 sm:px-6">{f.a}</div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
