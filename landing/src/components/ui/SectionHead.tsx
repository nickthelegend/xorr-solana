import type { ReactNode } from "react";
import { Reveal } from "@/components/motion/Reveal";

/** A section's opening: a small numbered label, the headline, and one paragraph. */
export function SectionHead({
  index,
  label,
  title,
  children,
  align = "left",
  id,
  className = "",
}: {
  index?: string;
  label: string;
  title: ReactNode;
  children?: ReactNode;
  align?: "left" | "center";
  id?: string;
  className?: string;
}) {
  const center = align === "center";
  return (
    <Reveal y={18} className={`${center ? "mx-auto text-center" : ""} max-w-3xl ${className}`}>
      <p className={`flex items-center gap-2.5 text-[13px] font-semibold uppercase tracking-[0.14em] text-accent ${center ? "justify-center" : ""}`}>
        {index ? <span className="tabular-nums text-accent/60">{index}</span> : null}
        {index ? <span aria-hidden className="h-px w-6 bg-accent/40" /> : null}
        {label}
      </p>
      <h2 id={id} className="mt-4 text-balance text-[clamp(2rem,4.6vw,3.6rem)] font-semibold leading-[1.02] tracking-[-0.045em] text-ink">
        {title}
      </h2>
      {children ? (
        <div className={`mt-5 max-w-2xl text-pretty text-[16.5px] leading-[1.6] text-ink/65 md:text-[18px] ${center ? "mx-auto" : ""}`}>{children}</div>
      ) : null}
    </Reveal>
  );
}
