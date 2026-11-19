import type { ReactNode } from "react";

type RevealProps = {
  children?: ReactNode;
  className?: string;
  /** Seconds before it starts. */
  delay?: number;
  /** Kept for older callers; every reveal now rises the same 16 px. */
  y?: number;
  /** Play on load instead of when scrolled into view. */
  immediate?: boolean;
};

/**
 * A block that fades in and rises 16 px, once: on load when `immediate`, otherwise when it scrolls into view
 * (globals.css "Motion", components/motion/ScrollFX.tsx). Transform and opacity only, still under reduced motion.
 */
export function Reveal({ children, className = "", delay = 0, immediate = false }: RevealProps) {
  if (immediate) {
    return (
      <div className={`animate-rise ${className}`} style={delay ? { animationDelay: `${delay}s` } : undefined}>
        {children}
      </div>
    );
  }
  return (
    <div data-reveal data-reveal-delay={delay ? Math.round(delay * 1000) : undefined} className={className}>
      {children}
    </div>
  );
}
