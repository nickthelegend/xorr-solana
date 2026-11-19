import Image from "next/image";

/**
 * A phone around a real screen from the iOS app (grokbot/runs/xorr-screens/final, 1206 × 2622 at 3x). The bezel is
 * drawn in CSS so the screenshot stays sharp; the screen keeps its true aspect.
 */
export function Phone({
  src,
  alt,
  className = "",
  sizes = "(min-width: 1024px) 300px, 60vw",
  eager = false,
  tilt = true,
}: {
  src: string;
  alt: string;
  className?: string;
  sizes?: string;
  eager?: boolean;
  /** Lean with the scroll (components/motion/ScrollFX.tsx). */
  tilt?: boolean;
}) {
  // Positioned by the caller when it passes absolute; otherwise relative, so the island sits on the screen.
  const position = /(^|\s)(absolute|fixed)(\s|$)/.test(className) ? "" : "relative";
  return (
    <figure
      data-tilt={tilt ? "" : undefined}
      className={`${position} rounded-[46px] bg-[linear-gradient(160deg,#2a2833,#0c0b10_40%,#1a1820)] p-[9px] shadow-[0_50px_100px_-30px_rgba(0,0,0,0.9),0_30px_80px_-40px_rgba(171,159,242,0.45),inset_0_0_0_1px_rgba(255,255,255,0.08)] ${className}`}
    >
      <div className="relative overflow-hidden rounded-[38px] bg-black [aspect-ratio:1206/2622]">
        <Image
          src={src}
          alt={alt}
          fill
          sizes={sizes}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : undefined}
          className="object-cover object-top"
        />
      </div>
      <span aria-hidden className="pointer-events-none absolute left-1/2 top-[17px] h-[22px] w-[30%] -translate-x-1/2 rounded-full bg-black" />
    </figure>
  );
}
