import Image from "next/image";
import { AppLink } from "@/components/AppLink";
import { Icon } from "@/components/ui/Icon";

export const SECTIONS = [
  { href: "#products", label: "Products" },
  { href: "#how", label: "How it works" },
  { href: "#safety", label: "Safety" },
  { href: "#faq", label: "FAQ" },
] as const;

/** The bar over the hero: the wordmark, the page's sections on wider screens, and the one way into the app. */
export function Nav() {
  return (
    <nav aria-label="Main" className="relative z-20 flex w-full max-w-6xl items-center justify-between gap-4 px-5 pt-5 sm:px-8 sm:pt-6">
      <a href="#top" aria-label="XORR, back to top" className="-ml-2 inline-flex min-h-11 items-center px-2">
        <Image src="/brand/xorr-wordmark.png" alt="XORR" width={841} height={182} loading="eager" className="h-[14px] w-auto" />
      </a>
      <ul className="hidden items-center gap-1 rounded-full border border-white/10 bg-black/40 p-1 backdrop-blur-md md:flex">
        {SECTIONS.map((s) => (
          <li key={s.href}>
            <a
              href={s.href}
              className="inline-flex h-9 items-center rounded-full px-4 text-[13.5px] text-ink/65 transition-colors duration-200 hover:bg-white/[0.06] hover:text-ink"
            >
              {s.label}
            </a>
          </li>
        ))}
      </ul>
      <AppLink
        missingLabel="Setup required"
        className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.07] px-4 text-[13.5px] font-medium text-ink backdrop-blur-md transition-colors duration-200 hover:border-white/25 hover:bg-white/[0.12]"
      >
        Open web app
        <Icon name="arrowUpRight" className="size-3.5" strokeWidth={2} />
      </AppLink>
    </nav>
  );
}
