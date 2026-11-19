import Link from "next/link";
import { Art } from "@/components/ui/Art";
import { Phone } from "@/components/ui/Phone";
import { SectionHead } from "@/components/ui/SectionHead";
import { LimitsDemo } from "@/components/home/LimitsDemo";

/** 02: the limits you sign, and the stop. Facts from README.md "What it does" and server/src/solana/grant.ts. */
export function LimitsSection() {
  return (
    <section id="limits" aria-labelledby="limits-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-24 sm:px-6 lg:px-8 lg:pt-32">
      <SectionHead index="02" label="Your limits" id="limits-title" title={<>You set the rules.</>}>
        A daily cap, an end date, its own wallet. One tap stops it.
      </SectionHead>

      <div className="mt-12 grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <div data-reveal className="relative flex min-h-[480px] items-start justify-center overflow-hidden rounded-[32px] bg-panel px-6 pt-10 sm:min-h-[560px] sm:pt-14">
          <div aria-hidden className="absolute left-1/2 top-1/3 size-80 -translate-x-1/2 rounded-full bg-accent/20 blur-[90px]" />
          <Phone
            src="/screens/30-delegate.webp"
            alt="The Let the agent trade screen: what the agent can and can't do, shown before you sign."
            sizes="(min-width: 1024px) 300px, 62vw"
            className="relative z-10 w-[66%] max-w-[320px]"
          />
          <Art src="/art/scenes/limit-reached.webp" size={560} sizes="240px" className="absolute bottom-[-2%] left-[-3%] z-20 w-[42%] max-w-[230px]" drift="slow" />
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-32 bg-gradient-to-b from-transparent to-panel" />
        </div>
        <div data-reveal data-reveal-delay="120" className="flex flex-col gap-4">
          <LimitsDemo />
          <Link
            href="/security"
            className="lift group flex items-center justify-between gap-4 rounded-[24px] bg-panel p-5 text-[15px] font-semibold text-ink sm:p-6"
          >
            <span>
              What the agent can and can&apos;t do
              <span className="mt-0.5 block text-[13.5px] font-normal text-ink/50">And who enforces each rule.</span>
            </span>
            <span aria-hidden className="text-accent transition-transform duration-200 group-hover:translate-x-1">→</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
