import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PageHero } from "@/components/site/PageHero";
import { Art } from "@/components/ui/Art";
import { OpenXorr } from "@/components/ui/Button";
import { Phone } from "@/components/ui/Phone";

export const metadata: Metadata = {
  title: "How it works",
  description:
    "From sign-in to your first agent trade on Solana: a wallet that is yours, USDC to fund it, one permission you sign with a daily cap and end date, an agent or a strategy to run it, and a one-tap stop.",
  alternates: { canonical: "/how-it-works" },
};

/** The path through the app, from README.md "What it does" and the app's own screens. */
const STEPS = [
  {
    title: "Sign in. Get a wallet that is yours.",
    body: "Email, Google, X, GitHub or a Solana wallet. Privy creates a Solana wallet for you, and XORR never sees its key.",
    screen: "/screens/46-sign-in.webp",
    alt: "The XORR sign-in screen with email, wallet, Google and other options.",
    art: "/art/scenes/onb-agent.webp",
  },
  {
    title: "Add USDC, and a little SOL for fees.",
    body: "Send them to the address the app shows, or scan its Solana Pay code. Your balance is one number on Home.",
    screen: "/screens/01-home.webp",
    alt: "The XORR app's Home tab: the balance as one number, Add money and Trade, and popular stocks to start with.",
    art: "/art/scenes/deposit.webp",
  },
  {
    title: "Sign the agent's limits.",
    body: "One transaction from your wallet: a daily cap, how many days it runs, and the USDC it may use. The app lists what the agent can and can't do before you sign.",
    screen: "/screens/30-delegate.webp",
    alt: "The Let the agent trade screen, listing what the agent can and can't do and a Sign this permission button.",
    art: "/art/scenes/onb-keys.webp",
  },
  {
    title: "Hire the agent, copy a strategy, or join a crew.",
    body: "Tell the agent what to aim for and how much drawdown you can sit through, then chat with it. Or subscribe to a listing from the Strategy Market, or copy calls from your crew. You can still trade every market yourself.",
    screen: "/screens/28-goals.webp",
    alt: "The agent setup screen: what should your agent aim for, with goals to pick, and how much drawdown you can sit through: Steady, Balanced or Aggressive.",
    art: "/art/scenes/onb-copy.webp",
  },
  {
    title: "Read every reason. Stop in one tap.",
    body: "Every trade and every refusal shows up with its reason and an explorer link. Safety holds the permission and the stop, which signs a Revoke and needs no XORR server.",
    screen: "/screens/31-safety.webp",
    alt: "The Safety screen in the XORR app showing that nothing can trade yet, the permission, the allowlist and recovery.",
    art: "/art/scenes/kill-switch.webp",
  },
];

/** The parts, from README.md "How it works" and docs/v2/FEES.md "Shared execution". */
const PARTS = [
  { icon: "/art/icons/device.png", title: "The app", body: "Web and iPhone, one design. Your Privy wallet signs the grant, the revoke, your own trades and withdrawals." },
  { icon: "/art/icons/gear.png", title: "The executor", body: "The grant record, the one spend path every agent trade goes through, the scheduler for agents and exits, and the venue adapters." },
  { icon: "/art/icons/compass.png", title: "Solana", body: "USDC, xStocks as Token-2022 tokens, and every venue's program. Each fill is a transaction you can open in an explorer." },
  { icon: "/art/icons/pulse.png", title: "Fast sends", body: "Priority fee from recent fees, compute from simulation, Helius Sender when configured, websocket confirmation, and the time to land measured on every trade." },
];

export default function HowItWorks() {
  return (
    <main>
      <PageHero label="How it works" art="/art/scenes/help.webp" title={<>From sign-in to your agent&apos;s first trade.</>} actions={<OpenXorr size="lg" />}>
        Five steps, all in your own wallet. Nothing moves until you sign, and nothing keeps moving after you stop it.
      </PageHero>

      <section aria-label="Steps" className="mx-auto mt-16 max-w-7xl px-4 sm:px-6 lg:px-8">
        <ol className="grid gap-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="overflow-hidden rounded-[36px] bg-panel">
              <div className={`grid items-center gap-6 p-6 sm:p-10 md:grid-cols-2 lg:px-16 ${i % 2 ? "md:[&>*:first-child]:order-2" : ""}`}>
                <div>
                  <span className="grid size-11 place-items-center rounded-full bg-accent text-[16px] font-semibold tabular-nums text-accent-ink">{i + 1}</span>
                  <h2 className="mt-5 max-w-[18ch] text-balance text-[clamp(1.7rem,3.4vw,2.6rem)] font-semibold leading-[1.04] tracking-[-0.045em] text-ink">
                    {s.title}
                  </h2>
                  <p className="mt-4 max-w-md text-[16px] leading-[1.65] text-ink/62">{s.body}</p>
                </div>
                <div className="relative flex h-[420px] items-start justify-end sm:h-[460px] md:pr-[4%]">
                  <div aria-hidden className="absolute left-1/2 top-1/2 size-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/20 blur-[80px]" />
                  <Art src={s.art} size={720} sizes="200px" className="absolute bottom-[16%] left-0 z-30 w-[40%] max-w-[210px]" drift="slow" delay={i * 0.5} />
                  <Phone src={s.screen} alt={s.alt} sizes="260px" className="relative z-10 w-[58%] max-w-[260px]" />
                  <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-24 bg-gradient-to-b from-transparent to-panel" />
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="parts-title" className="mx-auto mt-28 max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 id="parts-title" className="text-[clamp(1.8rem,3.6vw,2.8rem)] font-semibold tracking-[-0.045em] text-ink">Under the hood</h2>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PARTS.map((p) => (
            <li key={p.title} className="rounded-[28px] bg-panel p-6">
              <Image src={p.icon} alt="" width={120} height={120} className="size-12" />
              <h3 className="mt-4 text-[17px] font-semibold text-ink">{p.title}</h3>
              <p className="mt-2 text-[14.5px] leading-[1.6] text-ink/60">{p.body}</p>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-[14.5px] text-ink/55">
          The details of the permission are on the{" "}
          <Link href="/security" className="font-semibold text-accent hover:underline">security page</Link>, and every fee is on the{" "}
          <Link href="/fees" className="font-semibold text-accent hover:underline">fees page</Link>.
        </p>
      </section>
    </main>
  );
}
