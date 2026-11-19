import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";

/** The small pill that sits above each section heading, with its lavender disc. */
export function Badge({ children, icon = "arrowUpRight" }: { children: ReactNode; icon?: IconName }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-raise py-1 pl-3.5 pr-1 text-[12.5px] font-medium text-ink/80">
      {children}
      <span aria-hidden className="grid size-5 place-items-center rounded-full bg-accent text-accent-ink">
        <Icon name={icon} className="size-3" strokeWidth={2.4} />
      </span>
    </span>
  );
}
