import type { Metadata } from "next";
import { Art } from "@/components/ui/Art";
import { ButtonLink } from "@/components/ui/Button";

export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false },
};

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-3xl flex-col items-center px-4 pb-10 pt-16 text-center sm:px-6">
      <Art src="/art/scenes/search.webp" size={720} eager sizes="260px" className="w-[220px]" drift="slow" />
      <p className="mt-6 text-[13px] font-semibold uppercase tracking-[0.14em] text-accent">404</p>
      <h1 className="mt-3 text-balance text-[clamp(2.2rem,5vw,3.6rem)] font-semibold leading-[1.02] tracking-[-0.05em] text-ink">
        Nothing trades at this address.
      </h1>
      <p className="mt-4 max-w-md text-[16px] leading-[1.6] text-ink/60">The page you asked for is not here. The agent, the strategies and every market are.</p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <ButtonLink href="/" size="lg">
          Back to XORR
        </ButtonLink>
        <ButtonLink href="/strategies" tone="ghost" size="lg">
          Live strategies
        </ButtonLink>
      </div>
    </main>
  );
}
