import Link from "next/link";
import type { ReactNode } from "react";
import { AppLink } from "@/components/AppLink";
import { Art } from "@/components/ui/Art";
import { ButtonLink, OpenXorr } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { XorrWordmark } from "@/components/XorrMark";
import { APP_URL, GITHUB_URL } from "@/lib/links";

const link = "inline-flex min-h-10 items-center text-[14.5px] text-ink/55 transition-colors duration-200 hover:text-ink";

/** The legal documents the web app serves at /legal/<doc>. */
const LEGAL = [
  { path: "/legal/terms", label: "Terms" },
  { path: "/legal/privacy", label: "Privacy" },
  { path: "/legal/risk", label: "Risk disclosure" },
];

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-[13px] font-semibold text-ink">{title}</p>
      <ul className="mt-3 space-y-0.5">{children}</ul>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="mx-auto mt-28 max-w-7xl px-4 pb-10 sm:px-6 lg:mt-40 lg:px-8">
      <div className="relative mb-4 overflow-hidden rounded-[40px] bg-panel">
        <div aria-hidden className="absolute -right-10 top-1/2 size-[420px] -translate-y-1/2 rounded-full bg-accent/25 blur-[110px]" />
        <div className="relative grid items-center gap-6 p-6 sm:p-10 md:grid-cols-[1.3fr_0.7fr] lg:p-14">
          <div>
            <p className="text-[clamp(2.2rem,5vw,4.2rem)] font-semibold leading-[0.98] tracking-[-0.055em] text-ink">
              Let the agent take <span className="whitespace-nowrap text-accent">the night shift.</span>
            </p>
            <p className="mt-4 max-w-lg text-[16.5px] leading-[1.6] text-ink/60">Sign its limits once. Read every reason. Stop it with one tap.</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <OpenXorr size="lg" />
              <ButtonLink href="/#ios-beta" tone="ghost" size="lg">
                Get the iOS beta
              </ButtonLink>
            </div>
          </div>
          <Art src="/art/scenes/streak.webp" size={720} sizes="(min-width: 768px) 320px, 60vw" className="mx-auto w-[64%] max-w-[320px] md:w-full" drift="slow" />
        </div>
      </div>
      <div className="rounded-[32px] bg-panel p-6 sm:p-10">
        <div className="grid gap-10 md:grid-cols-[1.5fr_1fr_1fr_1fr_1fr]">
          <div className="max-w-xs">
            <XorrWordmark className="text-[24px]" ground="#0f0f12" />
            <p className="mt-4 text-[14.5px] leading-relaxed text-ink/55">
              An AI agent that trades for you on Solana, inside limits you sign. Stocks, perps, predictions and memes in one
              app.
            </p>
          </div>
          <Column title="Product">
            <li><Link href="/#agent" className={link}>The agent</Link></li>
            <li><Link href="/#limits" className={link}>Limits and kill switch</Link></li>
            <li><Link href="/strategies" className={link}>Strategies</Link></li>
            <li><Link href="/#crews" className={link}>Crews</Link></li>
            <li><Link href="/#markets" className={link}>Markets</Link></li>
          </Column>
          <Column title="Learn">
            <li><Link href="/how-it-works" className={link}>How it works</Link></li>
            <li><Link href="/security" className={link}>Security</Link></li>
            <li><Link href="/fees" className={link}>Fees</Link></li>
            <li><Link href="/#faq" className={link}>FAQ</Link></li>
          </Column>
          <Column title="Get XORR">
            <li>
              <AppLink className={link} missingLabel="Web app: setup required">
                Open XORR on the web
              </AppLink>
            </li>
            <li><Link href="/#ios-beta" className={link}>iOS beta</Link></li>
            <li><Link href="/hiring" className={link}>We&apos;re hiring</Link></li>
            <li>
              <a href={GITHUB_URL} className={link} target="_blank" rel="noopener noreferrer">
                GitHub
              </a>
            </li>
          </Column>
          {APP_URL ? (
            <Column title="Legal">
              {LEGAL.map((d) => (
                <li key={d.path}>
                  <AppLink path={d.path} className={link}>
                    {d.label}
                  </AppLink>
                </li>
              ))}
            </Column>
          ) : null}
        </div>

        <div className="mt-12 flex flex-col gap-4 border-t border-white/[0.06] pt-6 text-[13px] leading-relaxed text-ink/45 md:flex-row md:items-center md:justify-between">
          <p className="max-w-2xl">
            © 2026 XORR. Solana only. Trading can lose money, and leverage can lose it faster; nothing here is investment
            advice. Past results, backtests included, say nothing about tomorrow.
          </p>
          <div className="flex items-center gap-4">
            <span>Art generated with ChatGPT</span>
            <a
              href={GITHUB_URL}
              aria-label="XORR on GitHub"
              target="_blank"
              rel="noopener noreferrer"
              className="grid size-11 place-items-center rounded-full bg-raise text-ink/70 transition-colors duration-200 hover:text-ink"
            >
              <Icon name="github" className="size-4" />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
