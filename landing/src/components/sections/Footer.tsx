import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { AppLink } from "@/components/AppLink";
import { Icon } from "@/components/ui/Icon";
import { SECTIONS } from "@/components/sections/Nav";
import { APP_URL, GITHUB_URL } from "@/lib/links";

const link = "inline-flex min-h-11 items-center text-[14px] text-ink/55 transition-colors duration-200 hover:text-ink";

/** The legal documents the web app serves at /legal/<doc> (app/legal/[doc].tsx, src/legal/documents.ts). */
const LEGAL = [
  { path: "/legal/terms", label: "Terms" },
  { path: "/legal/privacy", label: "Privacy" },
  { path: "/legal/risk", label: "Risk disclosure" },
];

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-[12px] font-medium uppercase tracking-[0.14em] text-ink/35">{title}</p>
      <ul className="mt-2">{children}</ul>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="relative z-10 mx-4 mt-24 border-t border-white/[0.08] pb-4 pt-12 sm:mx-8 md:mt-32">
      <div className="mx-auto grid max-w-6xl gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="max-w-xs">
          <Image src="/brand/xorr-wordmark.png" alt="XORR" width={841} height={182} className="h-[14px] w-auto" />
          <p className="mt-4 text-[14px] leading-relaxed text-ink/50">
            Stocks, perps, predictions and memes in one Solana app, from a wallet only you control.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {["iPhone app", "Android app"].map((label) => (
              <span
                key={label}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 text-[12.5px] text-ink/50"
              >
                <Icon name="phone" className="size-3.5" />
                {label}
                <span className="text-ink/30">· Coming soon</span>
              </span>
            ))}
          </div>
        </div>

        <Column title="Product">
          {SECTIONS.map((s) => (
            <li key={s.href}>
              <a href={s.href} className={link}>
                {s.label}
              </a>
            </li>
          ))}
        </Column>

        <Column title="Get started">
          <li>
            <AppLink className={link} missingLabel="Web app: setup required">
              Open web app
            </AppLink>
          </li>
          <li>
            <a href="#beta" className={link}>
              Join the beta
            </a>
          </li>
          <li>
            <a href="#watch" className={link}>
              Watch the film
            </a>
          </li>
          <li>
            <Link href="/hiring" className={link}>
              We&apos;re hiring
            </Link>
          </li>
        </Column>

        {/* The legal documents live in the web app; without its address there is nothing true to link to. */}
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

      <div className="mx-auto mt-12 flex max-w-6xl flex-col items-center justify-between gap-4 border-t border-white/[0.06] pt-6 text-[13px] text-ink/40 sm:flex-row">
        <span>© 2026 XORR. Trading can lose money.</span>
        <a
          href={GITHUB_URL}
          aria-label="XORR on GitHub"
          className="grid size-11 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-ink/70 transition-colors duration-200 hover:text-ink"
        >
          <Icon name="github" className="size-4" />
        </a>
      </div>
    </footer>
  );
}
