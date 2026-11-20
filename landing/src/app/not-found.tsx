import type { Metadata } from "next";
import Link from "next/link";
import { Agent } from "@/components/Agent";
import { Icon } from "@/components/ui/Icon";
import { XorrWordmark } from "@/components/XorrMark";

export const metadata: Metadata = {
  title: "Page not found — xorr",
};

/** The 404: the site's dark sheet, the wordmark home, and the agent with its map. */
export default function NotFound() {
  return (
    <main className="pb-3">
      <div className="relative mx-2 mt-2 flex min-h-[calc(100svh-20px)] flex-col overflow-hidden rounded-[32px] border border-white/[0.06] bg-[#060608] sm:mx-3 sm:mt-3 sm:min-h-[calc(100svh-24px)]">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(85%_45%_at_50%_-8%,rgba(47,91,255,0.45)_0%,rgba(28,52,180,0.16)_45%,transparent_75%)]"
        />
        <div aria-hidden className="noise pointer-events-none absolute inset-0" />

        <header className="relative z-10 flex items-center justify-between px-6 pt-7 sm:px-10">
          <Link href="/" aria-label="xorr home">
            <XorrWordmark height={18} />
          </Link>
        </header>

        <section className="relative z-10 mx-auto flex max-w-2xl flex-1 flex-col items-center justify-center px-6 pb-20 pt-10 text-center">
          <Agent
            pose="lost"
            alt="The XORR agent studying a map, with a compass beside it and a question mark over its head"
            sizes="(min-width: 768px) 260px, 200px"
            className="w-[200px] md:w-[260px]"
            preload
          />
          <p className="mt-8 text-[12px] font-medium uppercase tracking-[0.16em] text-ink/45">404</p>
          <h1 className="mt-3 text-balance font-display text-[clamp(2rem,4.4vw,3.25rem)] font-medium leading-[1.06] tracking-[-0.04em]">
            This page could not be found.
          </h1>
          <Link
            href="/"
            className="mt-8 inline-flex h-11 items-center gap-1.5 rounded-full bg-ink px-5 text-[14px] font-medium text-[#07080a] transition-colors duration-200 hover:bg-white"
          >
            Back to xorr
            <Icon name="arrowUpRight" className="size-4" strokeWidth={2} />
          </Link>
        </section>
      </div>
    </main>
  );
}
