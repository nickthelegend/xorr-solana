import { Art } from "@/components/ui/Art";
import { ButtonLink } from "@/components/ui/Button";
import { SectionHead } from "@/components/ui/SectionHead";
import { CAN, CANNOT } from "@/lib/agent-rules";

function Mark({ ok }: { ok: boolean }) {
  return (
    <span aria-hidden className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${ok ? "bg-accent text-accent-ink" : "bg-raise text-ink/70"}`}>
      <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
        {ok ? <path d="m5 12.5 4.5 4.5L19 7.5" /> : <path d="M7 7l10 10M17 7 7 17" />}
      </svg>
    </span>
  );
}

/** What the agent can and cannot do, in short; the long form is /security. */
export function SecurityBand() {
  return (
    <section id="safety" aria-labelledby="safety-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-24 sm:px-6 lg:px-8 lg:pt-32">
      <div className="grid items-end gap-8 lg:grid-cols-[1.2fr_0.8fr]">
        <SectionHead label="Security" id="safety-title" title={<>Your keys stay yours.</>}>
          The agent can only spend what you allow, and you can stop it anytime.
        </SectionHead>
        <div className="relative flex items-end justify-between gap-4 lg:flex-col lg:items-end">
          <Art src="/art/scenes/l-security.webp" size={720} sizes="260px" className="w-[160px] lg:w-[250px]" drift="slow" />
          <ButtonLink href="/security" tone="ghost" arrow>
            Security details
          </ButtonLink>
        </div>
      </div>
      <div data-reveal className="mt-10 grid gap-4 md:grid-cols-2">
        <div className="rounded-[28px] bg-panel p-6 sm:p-8">
          <h3 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">It can</h3>
          <ul className="mt-5 grid gap-4">
            {CAN.map((c) => (
              <li key={c.title} className="flex gap-3">
                <Mark ok />
                <span className="text-[16px] font-semibold leading-[1.45] text-ink">{c.title}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-[28px] bg-panel p-6 sm:p-8">
          <h3 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">It can&apos;t</h3>
          <ul className="mt-5 grid gap-4">
            {CANNOT.map((c) => (
              <li key={c.title} className="flex gap-3">
                <Mark ok={false} />
                <span className="text-[16px] font-semibold leading-[1.45] text-ink">{c.title}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
