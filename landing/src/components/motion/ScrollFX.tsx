"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * The page's scroll motion, in one place (globals.css "Motion"):
 *   [data-reveal]  gets data-in the first time it scrolls into view, which fades it in and lifts it 16 px;
 *                  `data-reveal-delay="120"` staggers it;
 *   [data-tilt]    leans up to 4 degrees with its distance from the middle of the window.
 * Transform and opacity only. With reduced motion everything is shown at once and nothing leans.
 * Re-runs on every navigation and watches the page for blocks that render later (live lists).
 */
export function ScrollFX() {
  const pathname = usePathname();

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const seen = new WeakSet<Element>();

    const reveal = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.setAttribute("data-in", "");
          reveal.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );

    const tilts = new Set<HTMLElement>();
    const scan = () => {
      document.querySelectorAll<HTMLElement>("[data-reveal]").forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        const delay = el.dataset.revealDelay;
        if (delay) el.style.setProperty("--reveal-delay", `${Number(delay)}ms`);
        if (reduce) el.setAttribute("data-in", "");
        else reveal.observe(el);
      });
      if (!reduce) document.querySelectorAll<HTMLElement>("[data-tilt]").forEach((el) => tilts.add(el));
    };
    scan();

    let frame = 0;
    const lean = () => {
      frame = 0;
      const vh = window.innerHeight;
      tilts.forEach((el) => {
        if (!el.isConnected) {
          tilts.delete(el);
          return;
        }
        const r = el.getBoundingClientRect();
        if (r.bottom < -200 || r.top > vh + 200) return;
        const offset = (r.top + r.height / 2 - vh / 2) / vh;
        const deg = Math.max(-4, Math.min(4, offset * 6));
        el.style.setProperty("--tilt", `${deg.toFixed(2)}deg`);
      });
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(lean);
    };
    if (!reduce) {
      lean();
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("resize", onScroll, { passive: true });
    }

    let pending: ReturnType<typeof setTimeout> | null = null;
    const mutations = new MutationObserver(() => {
      if (pending) return;
      pending = setTimeout(() => {
        pending = null;
        scan();
        onScroll();
      }, 120);
    });
    mutations.observe(document.body, { childList: true, subtree: true });

    return () => {
      reveal.disconnect();
      mutations.disconnect();
      if (pending) clearTimeout(pending);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [pathname]);

  return null;
}
