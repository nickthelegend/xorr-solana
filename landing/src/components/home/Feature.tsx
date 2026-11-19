import Image from "next/image";
import type { ReactNode } from "react";

/** A point inside a section: a glass icon from the art set, a short title and a sentence or two. */
export function Feature({ icon, title, children, className = "" }: { icon: string; title: string; children: ReactNode; className?: string }) {
  return (
    <li className={`rounded-[24px] bg-panel p-5 sm:p-6 ${className}`}>
      <Image src={icon} alt="" width={120} height={120} className="size-12" />
      <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.02em] text-ink">{title}</h3>
      <p className="mt-2 text-[14.5px] leading-[1.6] text-ink/60">{children}</p>
    </li>
  );
}
