"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { XorrWordmark } from "@/components/XorrMark";
import { OpenXorr } from "@/components/ui/Button";

export const NAV = [
  { href: "/#agent", label: "Agent" },
  { href: "/strategies", label: "Strategies" },
  { href: "/#markets", label: "Markets" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/security", label: "Security" },
  { href: "/fees", label: "Fees" },
] as const;

/** The bar on every page: the wordmark, the pages, and the one way into the app. Below 1024px the pages fold into a sheet. */
export function Nav() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <header
      className={`sticky top-0 z-50 transition-[background-color,backdrop-filter] duration-300 ${
        scrolled || open ? "bg-black/75 backdrop-blur-xl" : "bg-transparent"
      }`}
    >
      <nav aria-label="Main" className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:h-[72px] lg:px-8">
        <Link href="/" aria-label="XORR home" className="-ml-1 inline-flex min-h-11 items-center rounded-xl px-1 text-[22px]" onClick={() => setOpen(false)}>
          <XorrWordmark />
        </Link>

        <ul className="hidden items-center gap-1 lg:flex">
          {NAV.map((n) => {
            const active = !n.href.startsWith("/#") && pathname === n.href;
            return (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex h-10 items-center rounded-full px-4 text-[14.5px] font-medium transition-colors duration-200 ${
                    active ? "bg-raise text-ink" : "text-ink/65 hover:bg-white/[0.05] hover:text-ink"
                  }`}
                >
                  {n.label}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="flex items-center gap-2">
          <OpenXorr className="!h-10 !px-4 !text-[14px] sm:!h-11 sm:!px-5" />
          <button
            type="button"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen((o) => !o)}
            className="grid size-11 place-items-center rounded-full bg-raise text-ink transition-colors hover:bg-raise-hover lg:hidden"
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
              {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 8h16M4 16h16" />}
            </svg>
          </button>
        </div>
      </nav>

      <div id="mobile-menu" hidden={!open} className="h-[calc(100svh-64px)] overflow-y-auto border-t border-white/[0.06] bg-black px-4 pb-10 pt-4 lg:hidden">
        <ul className="flex flex-col">
          {NAV.map((n) => (
            <li key={n.href}>
              <Link
                href={n.href}
                onClick={() => setOpen(false)}
                className="flex min-h-14 items-center justify-between border-b border-white/[0.06] text-[20px] font-semibold tracking-[-0.02em] text-ink"
              >
                {n.label}
                <span aria-hidden className="text-ink/30">→</span>
              </Link>
            </li>
          ))}
          <li>
            <Link
              href="/#ios-beta"
              onClick={() => setOpen(false)}
              className="flex min-h-14 items-center justify-between border-b border-white/[0.06] text-[20px] font-semibold tracking-[-0.02em] text-ink"
            >
              iOS beta
              <span aria-hidden className="text-ink/30">→</span>
            </Link>
          </li>
        </ul>
      </div>
    </header>
  );
}
