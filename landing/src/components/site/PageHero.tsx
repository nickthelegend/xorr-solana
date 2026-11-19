import type { ReactNode } from "react";
import { Art } from "@/components/ui/Art";

/** The top of every inner page: a label, the page's promise, one paragraph, and a piece of the art beside it. */
export function PageHero({ label, title, children, art, actions }: { label: string; title: ReactNode; children: ReactNode; art: string; actions?: ReactNode }) {
  return (
    <section className="relative isolate overflow-hidden">
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(55%_60%_at_75%_10%,rgba(171,159,242,0.24),transparent_70%)]" />
      <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 pb-6 pt-10 sm:px-6 md:grid-cols-[1.4fr_0.6fr] lg:px-8 lg:pt-16">
        <div>
          <p className="animate-rise text-[13px] font-semibold uppercase tracking-[0.14em] text-accent">{label}</p>
          <h1 className="mt-4 max-w-4xl animate-rise text-balance text-[clamp(2.5rem,6vw,5rem)] font-semibold leading-[0.98] tracking-[-0.055em] text-ink [animation-delay:60ms]">
            {title}
          </h1>
          <div className="mt-6 max-w-2xl animate-rise text-pretty text-[17px] leading-[1.6] text-ink/65 [animation-delay:120ms] md:text-[19px]">{children}</div>
          {actions ? <div className="mt-8 flex flex-wrap gap-3">{actions}</div> : null}
        </div>
        <Art src={art} size={720} eager sizes="(min-width: 768px) 360px, 60vw" className="mx-auto w-[62%] max-w-[360px] md:w-full" drift="slow" />
      </div>
    </section>
  );
}
