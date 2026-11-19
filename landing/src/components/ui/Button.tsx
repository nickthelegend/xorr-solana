import Link from "next/link";
import type { ReactNode } from "react";
import { AppLink } from "@/components/AppLink";
import { Icon } from "@/components/ui/Icon";

export type ButtonTone = "primary" | "ghost" | "quiet";
export type ButtonSize = "md" | "lg";

/** The phone's buttons: a lavender pill with deep ink for the one primary action, a grey pill for everything else. */
export function buttonClass(tone: ButtonTone = "primary", size: ButtonSize = "md") {
  const base =
    "group inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-semibold tracking-[-0.01em] transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97] select-none";
  const sizes = { md: "h-11 px-5 text-[14.5px]", lg: "h-14 px-7 text-[16px]" } as const;
  const tones = {
    primary: "bg-accent text-accent-ink hover:bg-accent-hover",
    ghost: "bg-raise text-ink hover:bg-raise-hover",
    quiet: "text-ink/75 hover:text-ink",
  } as const;
  return `${base} ${sizes[size]} ${tones[tone]}`;
}

type Common = { children: ReactNode; tone?: ButtonTone; size?: ButtonSize; className?: string; arrow?: boolean };

/** A link styled as a button; `href` starting with "/" or "#" stays inside the site. */
export function ButtonLink({ href, children, tone = "primary", size = "md", className = "", arrow = false }: Common & { href: string }) {
  const inner = (
    <>
      {children}
      {arrow ? <Icon name="arrowUpRight" className="size-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" strokeWidth={2.2} /> : null}
    </>
  );
  const cls = `${buttonClass(tone, size)} ${className}`;
  if (href.startsWith("/") || href.startsWith("#")) {
    return (
      <Link href={href} className={cls}>
        {inner}
      </Link>
    );
  }
  return (
    <a href={href} className={cls} target="_blank" rel="noopener noreferrer">
      {inner}
    </a>
  );
}

/** "Open XORR": the web app, or a visibly disabled "Setup required" when its address is not configured. */
export function OpenXorr({ size = "md", className = "", label = "Open XORR" }: { size?: ButtonSize; className?: string; label?: string }) {
  return (
    <AppLink className={`${buttonClass("primary", size)} ${className}`} missingLabel="Open XORR: setup required">
      {label}
      <Icon name="arrowUpRight" className="size-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" strokeWidth={2.2} />
    </AppLink>
  );
}
