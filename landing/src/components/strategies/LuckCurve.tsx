import { benchmark } from "@/lib/luck";

const MAX_N = 60;
const H = 50;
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
    <svg viewBox={`-2 -4 104 ${H + 12}`} className="w-full" role="img" aria-label="The luck bar rises the more versions of a strategy its author tried.">
      <defs>
        <clipPath id={`${id}-clip`}>
          <rect className="draw-clip" x={-2} y={-4} width={104} height={H + 8} />
        </clipPath>
        <linearGradient id={`${id}-fill`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#AB9FF2" stopOpacity="0.35" />
          <stop offset="1" stopColor="#AB9FF2" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0, 1, 2].map((v) => (
        <line key={v} x1={0} x2={100} y1={H - (v / Y_MAX) * H} y2={H - (v / Y_MAX) * H} stroke="rgba(247,247,248,0.07)" strokeWidth={0.3} />
      ))}
      <g clipPath={`url(#${id}-clip)`}>
        <polygon points={area} fill={`url(#${id}-fill)`} />
        <polyline points={pts.join(" ")} fill="none" stroke="#AB9FF2" strokeWidth={1.1} strokeLinejoin="round" strokeLinecap="round" />
      </g>
      <text x={0} y={H + 7} fill="rgba(247,247,248,0.45)" fontSize={3.4}>1 version tried</text>
      <text x={100} y={H + 7} fill="rgba(247,247,248,0.45)" fontSize={3.4} textAnchor="end">{MAX_N} versions</text>
    </svg>
  );
}
