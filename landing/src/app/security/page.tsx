import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PageHero } from "@/components/site/PageHero";
import { OpenXorr } from "@/components/ui/Button";
import { CAN, CANNOT, type Rule } from "@/lib/agent-rules";

export const metadata: Metadata = {
  title: "Security: what the agent can and cannot do",
  description:
    "How XORR's agent is limited on Solana: an SPL approval with a ceiling, a daily cap and end date checked on every trade, agent wallets you own, a one-tap Revoke that needs no XORR server, and a withdrawal allowlist with a 24-hour wait.",
  alternates: { canonical: "/security" },
};

/** The permission, step by step, from README.md and server/src/solana/grant.ts. */
const STEPS = [
  {
    icon: "/art/icons/wallet.png",
    title: "Your wallet, from the first sign-in",
    body: "Sign in with email, Google, X, GitHub or a Solana wallet. Privy creates a Solana wallet that is yours; XORR never sees its key and cannot recover it for you.",
  },
  {
    icon: "/art/icons/key.png",
    title: "One permission you sign",
    body: "An SPL ApproveChecked on your USDC for your daily cap times the days the agent runs, plus a sell approval on each stock so a stop-loss can fire while you are away. The chain lets the delegate move that total and nothing more.",
  },
  {
    icon: "/art/icons/gauge.png",
    title: "A cap and an end date on every trade",
    body: "SPL has no idea of a day or an expiry, so the daily cap and the end date live in the grant record, written only after the chain confirms the grant, and XORR's executor checks both before every spend.",
  },
  {
    icon: "/art/icons/grid.png",
    title: "A wallet per agent, if you want one",
    body: "An agent's wallet is a USDC token account you own, at an address derived from your key and the agent's id. You fund it in one signature; the chain stops that agent at what it holds, and you can take the money back at any time.",
  },
  {
    icon: "/art/icons/shield.png",
    title: "Stop, without asking us",
    body: "Stop signs an SPL Revoke on every account that names the bot, agent wallets included. From that block on nothing can trade, stop-losses included. It is your wallet talking to the token program; no XORR server takes part.",
  },
  {
    icon: "/art/icons/lock.png",
    title: "Withdrawals to known addresses",
    body: "You withdraw only to an address on your allowlist, and a new address is usable 24 hours after you add it, on the database's clock, not the phone's. Every change is written to the audit trail and pushed to your devices.",
  },
];

/** Checks on every spend, from README.md "Why it is built this way". */
const CHECKS = [
  "The live delegation on the chain, read before anything moves",
  "The grant record: the daily cap left today and the end date",
  "The agent's own rules: per-trade and per-day limits, which stocks, and whether it may enter while Nasdaq is shut",
  "The issuer's transfer gates for your wallet",
  "A live quote, and off hours the pool price against Pyth's Nasdaq feed (held past 1.2% in extended hours, 1.5% overnight)",
  "A refund to you if a swap does not fill",
];

/** What is not done yet, from docs/SECURITY.md. Said plainly. */
const GAPS = [
  "The delegate key lives on the executor's host. It must move to a KMS or an HSM before larger amounts ride on it.",
  "XORR has not had a third-party security audit yet.",
  "Certificate pinning in the apps is not implemented.",
  "The withdrawal allowlist is checked by the app and the executor, not by your wallet itself, so a tampered client holding your key could go around it.",
];

function RuleList({ rules, ok }: { rules: Rule[]; ok: boolean }) {
  return (
    <ul className="mt-5 grid gap-3">
      {rules.map((r) => (
        <li key={r.title} className="rounded-[20px] bg-black/40 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span aria-hidden className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${ok ? "bg-accent text-accent-ink" : "bg-raise text-ink/70"}`}>
              <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                {ok ? <path d="m5 12.5 4.5 4.5L19 7.5" /> : <path d="M7 7l10 10M17 7 7 17" />}
              </svg>
            </span>
            <span>
              <span className="block text-[15.5px] font-semibold text-ink">{r.title}</span>
              <span className="mt-1 block text-[14.5px] leading-[1.6] text-ink/60">{r.body}</span>
              <span className="mt-2 inline-block rounded-full bg-raise px-2.5 py-1 text-[11.5px] font-semibold text-ink/60">{r.tag}</span>
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function Security() {
  return (
    <main>
      <PageHero
        label="Security"
        art="/art/scenes/onb-keys.webp"
        title={<>The agent works for you. It never holds your keys.</>}
        actions={<OpenXorr size="lg" />}
      >
        XORR&apos;s safety is a permission you sign, with a ceiling the token program enforces, limits the executor checks on
        every trade, and a stop that is yours alone. Here is exactly who enforces what, and what is not done yet.
      </PageHero>

      <section aria-labelledby="can-title" className="mx-auto mt-16 max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 id="can-title" className="text-[clamp(1.8rem,3.6vw,2.8rem)] font-semibold tracking-[-0.045em] text-ink">
          What the agent can and can&apos;t do
        </h2>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <div className="rounded-[28px] bg-panel p-6 sm:p-8">
            <h3 className="text-[18px] font-semibold text-ink">It can</h3>
            <RuleList rules={CAN} ok />
          </div>
          <div className="rounded-[28px] bg-panel p-6 sm:p-8">
            <h3 className="text-[18px] font-semibold text-ink">It can&apos;t</h3>
            <RuleList rules={CANNOT} ok={false} />
          </div>
        </div>
      </section>

      <section aria-labelledby="how-title" className="mx-auto mt-28 max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 id="how-title" className="max-w-3xl text-balance text-[clamp(1.8rem,3.6vw,2.8rem)] font-semibold tracking-[-0.045em] text-ink">
          The permission, from sign-in to stop
        </h2>
        <ol className="mt-8 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-[28px] bg-panel p-6 sm:p-7">
              <div className="flex items-center justify-between">
                <Image src={s.icon} alt="" width={120} height={120} className="size-12" />
                <span className="text-[13px] font-semibold tabular-nums text-ink/30">{String(i + 1).padStart(2, "0")}</span>
              </div>
              <h3 className="mt-5 text-[18px] font-semibold tracking-[-0.02em] text-ink">{s.title}</h3>
              <p className="mt-2 text-[14.5px] leading-[1.65] text-ink/60">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="checks-title" className="mx-auto mt-28 max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-[32px] bg-panel p-6 sm:p-10">
            <h2 id="checks-title" className="text-[clamp(1.5rem,3vw,2.2rem)] font-semibold tracking-[-0.04em] text-ink">
              One spend path, six checks
            </h2>
            <p className="mt-3 text-[15px] leading-[1.6] text-ink/60">
              Every agent trade goes through a single chokepoint on the executor. No limit is enforced in the app; a tampered
              client can ask for anything and gets the same answer.
            </p>
            <ol className="mt-6 grid gap-2">
              {CHECKS.map((c, i) => (
                <li key={c} className="flex gap-3 rounded-[18px] bg-black/40 p-4 text-[14.5px] leading-[1.55] text-ink/75">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent/15 text-[12px] font-semibold tabular-nums text-accent">{i + 1}</span>
                  {c}
                </li>
              ))}
            </ol>
          </div>
          <div className="flex flex-col gap-4">
            <div className="rounded-[32px] bg-panel p-6 sm:p-10">
              <h2 className="text-[clamp(1.5rem,3vw,2.2rem)] font-semibold tracking-[-0.04em] text-ink">An audit trail you can check</h2>
              <p className="mt-3 text-[15px] leading-[1.6] text-ink/60">
                Every action and every refusal is written to an append-only, hash-chained trail with explorer links, and an
                export carries its own verification result, so whoever receives it does not have to trust the exporter.
                Strategy records follow the same rule and publish their head on Solana.
              </p>
              <Link href="/strategies" className="mt-5 inline-flex min-h-11 items-center font-semibold text-accent hover:text-accent-hover">
                Verify a strategy&apos;s record live →
              </Link>
            </div>
            <div className="rounded-[32px] bg-panel p-6 sm:p-10">
              <div className="flex items-center gap-3">
                <Image src="/art/icons/warning.png" alt="" width={120} height={120} className="size-10" />
                <h2 className="text-[clamp(1.4rem,2.6vw,1.9rem)] font-semibold tracking-[-0.04em] text-ink">Not done yet</h2>
              </div>
              <ul className="mt-5 grid gap-2.5">
                {GAPS.map((g) => (
                  <li key={g} className="flex gap-3 text-[14.5px] leading-[1.6] text-ink/65">
                    <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-ink/40" />
                    {g}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
