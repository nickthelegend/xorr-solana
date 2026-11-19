"use client";
/**
 * How XORR works, `/help` (2026-11-19): the phone's `app/help.tsx`, word for word: one hero, a row of section chips, one
 * card per part of the product, and the questions people ask before they let an agent trade. Every sentence is what the
 * app does today; the links go to the web pages for each part.
 */
import Link from "next/link";
import { useState } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { VenueLogo } from "@/components/VenueLogo";
import { cx } from "@/components/ui";
import { Page, PageHead, rise } from "@/components/social/parts";

type Section = { key: string; icon: IconName; glass: string; title: string; body: string; tags: string[]; link?: { label: string; href: string } };

const SECTIONS: readonly Section[] = [
  {
    key: "agents",
    icon: "sparkle",
    glass: "tab-agents",
    title: "Agents",
    body: "Your agent trades inside limits you sign. You set the daily cap and how long it runs. Stop it any time in Safety.",
    tags: ["You set the cap", "One-tap stop", "You sign the limits"],
    link: { label: "Open your agents", href: "/agents" },
  },
  {
    key: "strategies",
    icon: "candles",
    glass: "pulse",
    title: "Strategies",
    body: "Strategies show their live record since listing. A luck check says if it could be chance. Copy one with a budget.",
    tags: ["Proven live", "Luck verdict", "Copy with a budget"],
    link: { label: "Browse strategies", href: "/strategies" },
  },
  {
    key: "crews",
    icon: "users",
    glass: "chat",
    title: "Crews",
    body: "Groups that chat and post calls. A call is a market, a side and a size. Copy one at your own size.",
    tags: ["Calls", "Copy at your size", "Public or invite only"],
    link: { label: "Find a crew", href: "/crews" },
  },
  {
    key: "markets",
    icon: "chart",
    glass: "tab-markets",
    title: "Markets",
    body: "Stocks, perps, predictions and memes, all on Solana. Each order goes to the best venue. Every meme gets a safety check.",
    tags: ["Stocks", "Perps", "Predict", "Memes"],
    link: { label: "Open Discover", href: "/" },
  },
  {
    key: "safety",
    icon: "lock",
    glass: "shield",
    title: "Safety",
    body: "Your money stays in your own wallet. Withdrawals go only to addresses you approved. New addresses wait a day first.",
    tags: ["Your own wallet", "Allowlist", "Kill switch"],
    link: { label: "Open Safety", href: "/safety" },
  },
  {
    key: "fees",
    icon: "coins",
    glass: "gem",
    title: "Fees",
    body: "Every order shows its fees before you sign. Venue and network costs are shown on their own lines.",
    tags: ["Shown before you sign", "Network costs apart"],
  },
];

const FAQ: readonly [string, string][] = [
  ["Who holds my money?", "You do. It stays in your own Solana wallet. XORR never holds your key."],
  [
    "What can the agent do with my permission?",
    "Trade up to your daily cap. Sell your stock tokens so a stop-loss can fire. Nothing else.",
  ],
  ["How do I stop it?", "Hold the kill switch in Safety. It also stops by itself when the run time ends."],
  [
    "What is the luck verdict?",
    "A check on whether a record could be chance. It reads Likely luck, Fragile or Robust.",
  ],
  ["Can I withdraw any time?", "Yes, to an address you approved. A new address waits a day first."],
  ["Is this real money?", "Not on the test network, where test USDC is free. On mainnet, yes."],
];

const VENUES = ["xstocks", "jupiter", "phoenix", "jupperps", "pacifica", "adrena", "triad", "pumpfun", "geckoterminal", "solana"];

export default function HelpPage() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <Page width={1080}>
      <PageHead title="Help" />
      {/* The hero */}
      <section className="sx-fade mt-2 flex flex-col items-center gap-5 overflow-hidden rounded-panel bg-panel px-5 py-7 text-center sm:flex-row sm:px-8 sm:text-left">
        <img src="/art/scenes/help.png" alt="" width={150} height={150} className="h-[130px] w-[130px] shrink-0 object-contain sm:h-[150px] sm:w-[150px]" />
        <div className="min-w-0">
          <h2 className="text-[28px] font-semibold leading-tight tracking-[-0.025em] sm:text-[32px]">How XORR works</h2>
          <p className="mt-2 max-w-[560px] text-[15px] leading-relaxed text-ink-2">Stocks, perps, predictions and memes in one Solana app. An agent trades inside limits you sign.</p>
          <nav aria-label="Help sections" className="mt-4 flex flex-wrap justify-center gap-2 sm:justify-start">
            {SECTIONS.map((s) => (
              <a key={s.key} href={`#${s.key}`} className="inline-flex h-9 items-center rounded-full bg-chip px-3.5 text-[13px] font-medium text-ink transition-colors hover:bg-[#26272a]">
                {s.title}
              </a>
            ))}
            <a href="#questions" className="inline-flex h-9 items-center rounded-full bg-chip px-3.5 text-[13px] font-medium text-ink transition-colors hover:bg-[#26272a]">
              Questions
            </a>
          </nav>
        </div>
      </section>

      {/* One card per part */}
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        {SECTIONS.map((s, i) => (
          <section key={s.key} id={s.key} style={rise(i + 1).style} className={cx("sx-lift flex scroll-mt-[110px] flex-col rounded-panel bg-panel p-5", rise(i + 1).className)}>
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-raise">
                <img src={`/art/icons/${s.glass}.png`} alt="" width={28} height={28} className="h-7 w-7 object-contain" />
              </span>
              <h3 className="text-[17px] font-semibold">{s.title}</h3>
            </div>
            <p className="mt-3 text-[14px] leading-relaxed text-ink-2">{s.body}</p>
            {s.key === "markets" && (
              <div className="mt-3 flex flex-wrap gap-2" aria-label="The venues XORR trades on">
                {VENUES.map((v) => (
                  <VenueLogo key={v} venue={v} size={28} />
                ))}
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {s.tags.map((t) => (
                <span key={t} className="inline-flex h-7 items-center rounded-full bg-raise px-2.5 text-[12px] text-ink">
                  {t}
                </span>
              ))}
            </div>
            {s.link && (
              <Link href={s.link.href} className="mt-auto inline-flex items-center gap-1 self-start pt-4 text-[13px] font-semibold text-ink hover:underline">
                {s.link.label} <Icon name="chevronRight" size={14} />
              </Link>
            )}
          </section>
        ))}
      </div>

      {/* Questions */}
      <section id="questions" className="mt-6 scroll-mt-[110px]">
        <h2 className="mb-2 px-1 text-[17px] font-semibold">Questions</h2>
        <div className="divide-y divide-line overflow-hidden rounded-panel bg-panel">
          {FAQ.map(([q, a], i) => {
            const on = open === i;
            return (
              <div key={q}>
                <button
                  type="button"
                  aria-expanded={on}
                  aria-controls={`faq-${i}`}
                  onClick={() => setOpen(on ? null : i)}
                  className="flex min-h-[56px] w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-lavender/50"
                >
                  <span className="flex-1 text-[14px] font-medium">{q}</span>
                  <Icon name="chevronDown" size={16} className={cx("shrink-0 text-mute transition-transform motion-reduce:transition-none", on && "rotate-180")} />
                </button>
                {on && (
                  <p id={`faq-${i}`} className="sx-fade px-5 pb-4 text-[14px] leading-relaxed text-ink-2">
                    {a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </Page>
  );
}
