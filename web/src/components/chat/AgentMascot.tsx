/**
 * An agent in a chat (2026-11-21): the XORR agent mascot (the phone's `assets/art/agent-avatar.png`) on the raised grey,
 * and a small Agent badge beside its name. An agent's page is keyed by its persona (`art`), or by its id for an agent a
 * person made.
 */
import { cx } from "@/components/ui";
import type { ClubAgent } from "./types";

export const agentHref = (a: ClubAgent) => `/agents/${encodeURIComponent(a.art && !a.art.startsWith("custom:") ? a.art : a.id)}`;

export function AgentMascot({ size, className }: { size: number; className?: string }) {
  return (
    <span className={cx("flex shrink-0 items-end justify-center overflow-hidden rounded-full bg-[#1d1d21]", className)} style={{ width: size, height: size }} aria-hidden>
      <img src="/art/agent.webp" alt="" width={size} height={size} draggable={false} className="object-contain" style={{ width: size * 0.9, height: size * 0.9, marginBottom: -size * 0.04 }} />
    </span>
  );
}

export function AgentBadge() {
  return <span className="inline-flex h-[18px] shrink-0 items-center rounded-full bg-lavender/15 px-1.5 text-[10.5px] font-semibold text-lavender">Agent</span>;
}
