import Link from "next/link";
import { Art } from "@/components/ui/Art";
import type { ReactNode } from "react";

/** Answers from the repo's docs: README.md, docs/v2/FEES.md, STRATEGY-MARKET.md, PREDICT-VENUES.md and the app's own screens. */
export const FAQ: { q: string; a: ReactNode; text: string }[] = [
  {
    q: "Does XORR hold my money?",
    text: "No. When you sign in, Privy creates a Solana wallet that is yours, and XORR never sees its key. The agent gets a delegate key that can move only what you approved, and you can revoke it in one signature.",
    a: (
      <>
        No. When you sign in, Privy creates a Solana wallet that is yours, and XORR never sees its key. The agent gets a
        delegate key that can move only what you approved, and you can revoke it in one signature.{" "}
        <Link href="/security" className="font-semibold text-accent hover:underline">How the permission works</Link>.
      </>
    ),
  },
  {
    q: "How do I stop the agent?",
    text: "One tap. Stop signs an SPL Revoke on every account that names the bot, agent wallets included, so nothing can trade from that block on, stop-losses included. It works with XORR's servers down. Resume re-signs the same permission.",
    a: (
      <>
        One tap. Stop signs an SPL Revoke on every account that names the bot, agent wallets included, so nothing can
        trade from that block on, stop-losses included. It works with XORR&apos;s servers down. Resume re-signs the same
        permission.
      </>
    ),
  },
  {
    q: "What does XORR cost?",
    text: "XORR's own fee is 0.5% on Jupiter swaps (stocks and routable memes) when its referral account is set, and Jupiter keeps 20% of that. Perps, predictions and Pump.fun bonding-curve trades carry a 0% XORR fee. Venue, network and pool costs are separate and shown on every order.",
    a: (
      <>
        XORR&apos;s own fee is 0.5% on Jupiter swaps (stocks and routable memes) when its referral account is set, and
        Jupiter keeps 20% of that. Perps, predictions and Pump.fun bonding-curve trades carry a 0% XORR fee. Venue, network
        and pool costs are separate and shown on every order. <Link href="/fees" className="font-semibold text-accent hover:underline">All fees</Link>.
      </>
    ),
  },
  {
    q: "What is a luck score?",
    text: "It is the Deflated Sharpe Ratio of Bailey and López de Prado (2014). It asks how good the best of all the variants an author tried would look by luck alone, and discounts the strategy for it. Every compose, backtest and fork counts as a variant, so a strategy picked from 27 tries scores lower than one tried once.",
    a: (
      <>
        It is the Deflated Sharpe Ratio of Bailey and López de Prado (2014). It asks how good the best of all the variants
        an author tried would look by luck alone, and discounts the strategy for it. Every compose, backtest and fork counts
        as a variant, so a strategy picked from 27 tries scores lower than one tried once.{" "}
        <Link href="/strategies" className="font-semibold text-accent hover:underline">See it live</Link>.
      </>
    ),
  },
  {
    q: "Can a strategy author edit their record?",
    text: "Not without it showing. Listed rules are fixed (a change is a fork), the signal table is append-only, each signal is hashed onto the one before it, and the head is published as an SPL Memo on the executor's Solana cluster. Anyone can run the public verifier, which recomputes the chain and reads the anchors back.",
    a: (
      <>
        Not without it showing. Listed rules are fixed (a change is a fork), the signal table is append-only, each signal is
        hashed onto the one before it, and the head is published as an SPL Memo on the executor&apos;s Solana cluster.
        Anyone can run the public verifier, which recomputes the chain and reads the anchors back.
      </>
    ),
  },
  {
    q: "Which markets can I trade?",
    text: "Tokenized US stocks (xStocks), perps on Phoenix, Jupiter Perps, Pacifica, Velocity, Bullet, Bulk and GMTrade, predictions on the pm-AMM, Jupiter Prediction (Polymarket and Kalshi) and Triad, and memecoins through Jupiter and Pump.fun. All on Solana.",
    a: (
      <>
        Tokenized US stocks (xStocks), perps on Phoenix, Jupiter Perps, Pacifica, Velocity, Bullet, Bulk and GMTrade,
        predictions on the pm-AMM, Jupiter Prediction (Polymarket and Kalshi) and Triad, and memecoins through Jupiter and
        Pump.fun. All on Solana.
      </>
    ),
  },
  {
    q: "Can I use it from anywhere?",
    text: "Not everything. xStocks are not offered to US persons, and each prediction venue applies its own region rules; Jupiter Prediction, for example, is not available from US or South Korean IP addresses. The app shows each venue's notice before you trade.",
    a: (
      <>
        Not everything. xStocks are not offered to US persons, and each prediction venue applies its own region rules;
        Jupiter Prediction, for example, is not available from US or South Korean IP addresses. The app shows each
        venue&apos;s notice before you trade.
      </>
    ),
  },
  {
    q: "Is there an iPhone app?",
    text: "Yes, in a private TestFlight beta. TestFlight is invite-only, so there is no public link; join the list on this page to hold a place. The web app is open now.",
    a: (
      <>
        Yes, in a private TestFlight beta. TestFlight is invite-only, so there is no public link;{" "}
        <a href="#ios-beta" className="font-semibold text-accent hover:underline">join the list</a> to hold a place. The web
        app is open now.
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
            Questions, answered straight.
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
