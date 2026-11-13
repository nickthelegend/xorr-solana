import type { ReactNode } from "react";
import { AppLink } from "@/components/AppLink";
import { BlurWords } from "@/components/motion/BlurWords";
import { Reveal } from "@/components/motion/Reveal";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";

const inline = "font-medium text-ink/90 underline decoration-white/25 underline-offset-4 transition-colors hover:decoration-white/70";

/*
 * Answers come from the app's own behaviour: the beta gate and invite codes (src/beta/gate.ts, app/invite.tsx,
 * server/src/beta), custody and withdrawals (src/auth, server/src/withdrawals), the agent's rules
 * (server/src/bot/personas.ts, app/agent-home.tsx), fees (docs/v2/FEES.md), venues (docs/v2/VENUES.md, XORR-V2.md),
 * eligibility (src/legal/documents.ts) and the README's own known limitations.
 */
const FAQ: { q: string; a: ReactNode }[] = [
  {
    q: "How do I get into the beta?",
    a: (
      <>
        Open the web app and sign in. If the beta is closed, the app asks for an invite code before anything else; enter the
        one a friend sent you and you are in. No code yet? <a href="#beta" className={inline}>Join the waitlist</a>.
      </>
    ),
  },
  {
    q: "Where do invite codes come from?",
    a: "From people already in the beta. Every member gets a few personal codes on the app's Invite friends screen. A code looks like ABCDE-FGHJK and lets one person in. If the app says no code is needed, the beta is open and you go straight in.",
  },
  {
    q: "Who holds my money?",
    a: "You do. Your funds sit in a Solana wallet made for you at sign-in (or the wallet you signed in with), and XORR never sees its key. You sign your own trades, and withdrawals go only to addresses on your allowlist, each usable 24 hours after you add it.",
  },
  {
    q: "Can the agent trade for me?",
    a: "Not from the chat. There it reads live markets and your positions and answers, and it never places a trade for you. It can trade xStocks only after you set its limits: a capped approval you sign on chain, a daily cap and an end date. You can pause it, or revoke its permission from your wallet, at any time.",
  },
  {
    q: "What does it cost?",
    a: "The order sheet shows XORR's fee before you confirm, and says 0% when there is none. The venue's own fees, price impact and Solana network fees are shown separately. Keep a little SOL in your wallet for network fees.",
  },
  {
    q: "Which venues does XORR use?",
    a: "Stocks are Backed's xStocks through Jupiter. Perps come from Phoenix, Jupiter Perps, Pacifica, Adrena, Velocity, Bullet and Bulk. Predictions come from markets on the pm-AMM, including XORR Markets (a devnet preview for now), and from events Jupiter lists. Memecoins route through Jupiter, or along pump.fun's bonding curve for tokens that have not migrated yet.",
  },
  {
    q: "Can I use XORR from the United States?",
    a: "Backed does not offer xStocks to US persons, and the app refuses a buy the issuer's own checks would refuse. Jupiter's prediction events open only where they are allowed. It is up to you to know what you may trade where you live.",
  },
  {
    q: "Is there an iPhone or Android app?",
    a: "Not in the stores yet. The web app works in any modern browser, on a desktop or a phone. Pairing an xorrpad needs the phone app, which is not public yet.",
  },
  {
    q: "Is XORR audited?",
    a: (
      <>
        No. XORR has not had a third-party security audit yet. Trading can lose money, including inside every limit you set.{" "}
        <AppLink path="/legal/risk" hideWhenMissing className={inline}>
          Read the risk disclosure before you deposit.
        </AppLink>
      </>
    ),
  },
];

export function Faq() {
  return (
    <section id="faq" className="relative scroll-mt-6 px-4 pt-20 sm:px-8 md:pt-28">
      <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-16">
        <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
          <Reveal>
            <Badge>FAQ</Badge>
          </Reveal>
          <h2 className="mt-6 text-balance font-display text-[clamp(2.1rem,4.4vw,3.4rem)] font-medium leading-[1.05] tracking-[-0.04em]">
            <BlurWords text="Straight answers" />
          </h2>
          <Reveal delay={0.3}>
            <p className="mt-4 max-w-sm text-pretty text-[15px] leading-relaxed text-ink/60">
              Something not covered? Members can send feedback from inside the app, and the beta screen has a way to tell
              us when you are stuck.
            </p>
          </Reveal>
        </div>

        <Reveal delay={0.1} className="min-w-0">
          <ul className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {FAQ.map((item) => (
              <li key={item.q}>
                <details className="group">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-left font-display text-[16.5px] font-medium tracking-[-0.01em] text-ink/90 transition-colors hover:text-ink [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0">{item.q}</span>
                    <span className="grid size-8 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-ink/70 transition-transform duration-300 ease-out group-open:rotate-180 motion-reduce:transition-none">
                      <Icon name="chevronDown" className="size-4" strokeWidth={2} />
                    </span>
                  </summary>
                  <div className="pb-5 pr-2 text-pretty text-[15px] leading-relaxed text-ink/60 sm:pr-12">{item.a}</div>
                </details>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}
