import Image from "next/image";
import type { ReactNode } from "react";

/** A point inside a section: a glass icon from the art set, a short title and a sentence or two. */
export function Feature({ icon, title, children, className = "" }: { icon: string; title: string; children: ReactNode; className?: string }) {
  return (
    <li className={`flex gap-4 rounded-[24px] bg-panel p-5 sm:block sm:p-6 ${className}`}>
      <Image src={icon} alt="" width={120} height={120} className="size-11 shrink-0 sm:size-12" />
      <div className="min-w-0">
        <h3 className="text-[17px] font-semibold tracking-[-0.02em] text-ink sm:mt-4">{title}</h3>
        <p className="mt-1.5 text-[14.5px] leading-[1.6] text-ink/60 sm:mt-2">{children}</p>
      </div>
    </li>
  );
}
