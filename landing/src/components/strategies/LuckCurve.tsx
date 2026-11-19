import { benchmark } from "@/lib/luck";

const MAX_N = 60;
const H = 34;
const Y_MAX = 2.5;

/**
 * The luck bar rising with every version tried, drawn in from the left when it scrolls into view (the parent carries
 * data-reveal). The curve is the Deflated Sharpe benchmark with the variants' spread set to 1.
 */
export function LuckCurve({ id = "luck" }: { id?: string }) {
  const pts: string[] = [];
  for (let i = 1; i <= MAX_N; i++) {
    const x = ((i - 1) / (MAX_N - 1)) * 100;
    const y = H - (benchmark(i) / Y_MAX) * H;
    pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
  }
  const area = `0,${H} ${pts.join(" ")} 100,${H}`;
  return (
    <>
    <svg viewBox={`-2 -3 104 ${H + 4}`} className="w-full" role="img" aria-label="The luck bar rises the more versions of a strategy its author tried.">
      <defs>
        <clipPath id={`${id}-clip`}>
          <rect className="draw-clip" x={-2} y={-3} width={104} height={H + 6} />
        </clipPath>
        <linearGradient id={`${id}-fill`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#AB9FF2" stopOpacity="0.35" />
          <stop offset="1" stopColor="#AB9FF2" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0, 1, 2].map((v) => (
        <line key={v} x1={0} x2={100} y1={H - (v / Y_MAX) * H} y2={H - (v / Y_MAX) * H} stroke="rgba(247,247,248,0.08)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      ))}
      <g clipPath={`url(#${id}-clip)`}>
        <polygon points={area} fill={`url(#${id}-fill)`} />
        <polyline points={pts.join(" ")} fill="none" stroke="#AB9FF2" strokeWidth={3} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
      </g>
    </svg>
      <div className="mt-2 flex justify-between text-[12.5px] text-ink/45">
        <span>1 version tried</span>
        <span>{MAX_N} versions</span>
      </div>
    </>
  );
}
