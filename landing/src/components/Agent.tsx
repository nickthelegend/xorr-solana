import Image from "next/image";
import type { CSSProperties } from "react";

/**
 * The XORR agent: the soft lavender ghost with two dark eyes and a small silver X for a mouth, as the app draws it
 * (assets/art/). Each pose is a transparent WebP copy trimmed to the character: wave from agent-avatar.png, desk from
 * scenes/onb-agent.png, asleep from scenes/agent-paused.png, lost from scenes/l-lost.png.
 */
export const AGENT_POSES = {
  wave: { src: "/media/agent/agent.webp", width: 480, height: 474 },
  desk: { src: "/media/agent/agent-desk.webp", width: 616, height: 444 },
  asleep: { src: "/media/agent/agent-asleep.webp", width: 540, height: 560 },
  lost: { src: "/media/agent/agent-lost.webp", width: 640, height: 585 },
} as const;

export type AgentPose = keyof typeof AGENT_POSES;

type AgentProps = {
  pose: AgentPose;
  alt: string;
  /** Places and sizes the box; the art fills its width. */
  className?: string;
  sizes: string;
  /** A lavender glow behind the character, tuned to the ground it sits on; null for none. */
  glow?: CSSProperties | null;
  /** Offsets the bob so two agents on one screen do not move in step. */
  delay?: string;
  preload?: boolean;
};

const DEFAULT_GLOW: CSSProperties = {
  inset: "8% 6% 2%",
  background: "radial-gradient(closest-side, rgba(171,159,242,0.32), rgba(171,159,242,0.1) 55%, transparent)",
};

/** The agent, with a soft glow behind it and a 5px bob that stops under reduced motion. */
export function Agent({ pose, alt, className, sizes, glow = DEFAULT_GLOW, delay, preload }: AgentProps) {
  const art = AGENT_POSES[pose];
  return (
    <div className={className}>
      <div className="relative isolate">
        {glow ? <span aria-hidden className="pointer-events-none absolute -z-10 blur-xl" style={glow} /> : null}
        <div className="animate-bob motion-reduce:animate-none" style={delay ? { animationDelay: delay } : undefined}>
          <Image
            src={art.src}
            alt={alt}
            width={art.width}
            height={art.height}
            sizes={sizes}
            preload={preload}
            className="h-auto w-full select-none drop-shadow-[0_18px_28px_rgba(0,0,0,0.55)]"
            draggable={false}
          />
        </div>
      </div>
    </div>
  );
}
