import type { Metadata } from "next";
import { Reveal } from "@/components/motion/Reveal";
import { BlurWords } from "@/components/motion/BlurWords";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { HIRING_TELEGRAM } from "@/lib/links";

export const metadata: Metadata = {
  title: "We're hiring at XORR",
  description:
    "XORR is one Solana app for tokenized stocks, perps, prediction markets and memecoins. We're hiring engineers, a designer and a growth lead. Send your resume on Telegram.",
  alternates: { canonical: "/hiring" },
};

const ROLES = [
  {
    title: "Founding Engineer, Solana",
    tags: ["Rust", "Anchor", "Jupiter"],
    body: "On-chain permissions, agent wallets, perps, swaps through Jupiter and the pre-IPO pools. You have shipped a program to mainnet.",
  },
  {
    title: "Full-stack Engineer",
    tags: ["TypeScript", "React Native", "Postgres"],
    body: "The Expo app on iOS, Android and the web, and the executor behind it: Hono, Postgres and the scheduler that runs every trade.",
  },
  {
    title: "AI Agents Engineer",
    tags: ["LLMs", "Backtesting", "Risk"],
    body: "The agents themselves: what they watch, why they take a trade, and the rules that stop them. Explaining every decision is part of the job.",
  },
  {
    title: "Product Designer",
    tags: ["Mobile", "Motion", "Trading UI"],
    body: "Make a trading app feel calm. Screens, motion and the moments that build trust, from the first deposit to the one-tap stop.",
  },
  {
    title: "Growth & Community",
    tags: ["Solana", "Content", "Partnerships"],
    body: "Bring the first thousand traders in and keep them. Content, the Solana ecosystem, and partners who list with us.",
  },
];

/** A Telegram chat with the founder, with the message started for them. */
function applyLink(role?: string) {
  const text = role
    ? `Hi! I'd like to apply to XORR for the ${role} role. Here's my resume and links:`
    : "Hi! I'd like to work on XORR. Here's my resume and links:";
  return `https://t.me/${HIRING_TELEGRAM}?text=${encodeURIComponent(text)}`;
}

export default function Hiring() {
  return (
    <main className="px-2 pb-3 sm:px-4 lg:px-8">
      <div className="relative mx-auto mt-2 max-w-7xl overflow-hidden rounded-[32px] bg-panel sm:mt-4 sm:rounded-[40px]">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(85%_45%_at_50%_-8%,rgba(171,159,242,0.32)_0%,rgba(125,111,217,0.12)_45%,transparent_75%)]"
        />
        <div aria-hidden className="noise pointer-events-none absolute inset-0" />



        <section className="relative z-10 mx-auto flex max-w-4xl flex-col items-center px-6 pb-16 pt-20 text-center md:pt-28">
          <Reveal immediate>
            <Badge icon="users">We&apos;re hiring</Badge>
          </Reveal>
          <h1 className="mt-6 max-w-4xl text-balance text-[clamp(2.4rem,5.6vw,4.6rem)] font-semibold leading-[1.0] tracking-[-0.05em]">
            <BlurWords immediate delay={0.2} text="Build one Solana app for every market" />
          </h1>
          <Reveal immediate delay={0.7}>
            <p className="mt-5 max-w-xl text-[16px] leading-relaxed text-ink/60">
              XORR is an AI agent that trades for you on Solana inside limits you sign, with copy strategies, crews, and
              tokenized stocks, perps, prediction markets and memecoins in one app. We won the Stocklana hackathon, and we are a small team that wants a few more
              people who ship.
            </p>
          </Reveal>
          <Reveal immediate delay={0.9} className="mt-9">
            <a
              href={applyLink()}
              target="_blank"
              rel="noopener noreferrer"
              className="group inline-flex h-[52px] items-center gap-2 rounded-full bg-accent px-6 text-[15px] font-semibold text-accent-ink transition-[background-color,transform] duration-150 ease-out hover:bg-accent-hover active:scale-[0.97]"
            >
              Send your resume on Telegram
              <Icon name="arrowUpRight" className="size-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" strokeWidth={2} />
            </a>
          </Reveal>
          <Reveal immediate delay={1.05}>
            <p className="mt-4 text-[13px] text-ink/45">
              Message <span className="text-ink/75">@{HIRING_TELEGRAM}</span> on Telegram with your resume, GitHub or portfolio,
              and one thing you shipped that you are proud of.
            </p>
          </Reveal>
        </section>

        <section className="relative z-10 mx-auto max-w-5xl px-4 pb-24 sm:px-8">
          <h2 className="mb-6 px-2 text-[12px] font-medium uppercase tracking-[0.16em] text-ink/45">Open roles</h2>
          <ul className="grid gap-3">
            {ROLES.map((r, i) => (
              <li key={r.title}>
                <Reveal delay={i * 0.06} y={18}>
                  <a
                    href={applyLink(r.title)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex flex-col gap-4 rounded-[24px] bg-black/50 p-6 transition-[background-color] duration-200 hover:bg-black/80 md:flex-row md:items-center md:justify-between md:p-7"
                  >
                    <div className="max-w-2xl">
                      <h3 className="text-[clamp(1.25rem,2vw,1.5rem)] font-semibold tracking-[-0.02em] text-ink">{r.title}</h3>
                      <p className="mt-2 text-[14.5px] leading-relaxed text-ink/55">{r.body}</p>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {r.tags.map((t) => (
                          <span key={t} className="rounded-full bg-raise px-3 py-1 text-[12px] text-ink/70">
                            {t}
                          </span>
                        ))}
                        <span className="rounded-full bg-raise px-3 py-1 text-[12px] text-ink/70">Remote</span>
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full bg-raise px-4 py-2 text-[13px] font-semibold text-ink/80 transition-colors duration-200 group-hover:bg-accent group-hover:text-accent-ink md:self-center">
                      Apply
                      <Icon name="arrowUpRight" className="size-3.5" strokeWidth={2} />
                    </span>
                  </a>
                </Reveal>
              </li>
            ))}
          </ul>

          <Reveal y={18} className="mt-10">
            <div className="rounded-[24px] bg-accent p-6 text-center text-accent-ink md:p-8">
              <p className="text-[clamp(1.2rem,2vw,1.45rem)] font-medium tracking-[-0.02em]">Not on the list?</p>
              <p className="mx-auto mt-2 max-w-lg text-[14.5px] leading-relaxed text-accent-ink/75">
                If you can make XORR better, write anyway: send your resume and links on Telegram.
              </p>
              <a
                href={applyLink()}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 inline-flex h-11 items-center gap-1.5 rounded-full bg-accent-ink px-5 text-[14px] font-semibold text-ink transition-colors duration-200 hover:bg-black"
              >
                Message us on Telegram
                <Icon name="arrowUpRight" className="size-4" strokeWidth={2} />
              </a>
            </div>
          </Reveal>
        </section>
      </div>
    </main>
  );
}
