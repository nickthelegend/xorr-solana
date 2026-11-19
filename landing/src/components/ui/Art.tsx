import Image from "next/image";

type Drift = "none" | "float" | "slow";

/**
 * One of the glass-lavender 3D pieces (assets/art, generated with ChatGPT), with a few pixels of drift. The drift is
 * CSS, so `prefers-reduced-motion` stops it (globals.css).
 */
export function Art({
  src,
  alt = "",
  size,
  className = "",
  drift = "float",
  delay = 0,
  sizes,
  eager = false,
}: {
  src: string;
  alt?: string;
  /** Intrinsic pixel size of the square source. */
  size: number;
  className?: string;
  drift?: Drift;
  /** Seconds to offset the drift, so neighbours do not move in step. */
  delay?: number;
  sizes?: string;
  eager?: boolean;
}) {
  const motion = drift === "float" ? "animate-float" : drift === "slow" ? "animate-float-slow" : "";
  return (
    <div className={`${motion} ${className}`} style={delay ? { animationDelay: `${delay}s` } : undefined}>
      <Image
        src={src}
        alt={alt}
        width={size}
        height={size}
        sizes={sizes ?? `${Math.min(size, 360)}px`}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : undefined}
        className="h-auto w-full select-none"
        draggable={false}
      />
    </div>
  );
}
