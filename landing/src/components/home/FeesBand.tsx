import { ButtonLink } from "@/components/ui/Button";
import { SectionHead } from "@/components/ui/SectionHead";
import { FEE_HEADLINES } from "@/lib/fees";

/** The fee headline numbers, from docs/v2/FEES.md. The long form is /fees. */
export function FeesBand() {
  return (
    <section id="fees" aria-labelledby="fees-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-28 sm:px-6 lg:px-8 lg:pt-40">
      <div className="grid items-end gap-8 lg:grid-cols-[1.2fr_0.8fr]">
        <SectionHead label="Fees" id="fees-title" title={<>One fee line, on every order.</>}>
          XORR charges on Jupiter swaps and nothing else today. Venue, network and pool costs are separate, and every order
          sheet and receipt shows each one before you confirm.
        </SectionHead>
        <div className="flex lg:justify-end">
          <ButtonLink href="/fees" tone="ghost" arrow>
            Every fee, venue by venue
          </ButtonLink>
        </div>
      </div>
      <ul className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {FEE_HEADLINES.map((f) => (
          <li key={f.label} className="flex flex-col rounded-[28px] bg-panel p-6">
            <span className={`text-[clamp(2.6rem,5vw,3.6rem)] font-semibold leading-none tracking-[-0.05em] tabular-nums ${f.accent ? "text-accent" : "text-ink"}`}>
              {f.value}
            </span>
            <span className="mt-4 text-[15.5px] font-semibold text-ink">{f.label}</span>
            <span className="mt-1.5 text-[13.5px] leading-[1.55] text-ink/55">{f.note}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
