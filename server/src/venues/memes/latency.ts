import type { TradeReceipt } from '../../trade/sender.js';
const samples: Array<{
  owner: string;
  signature: string;
  ms: number;
  transport: string;
  landedAt: string;
}> = [];
export function recordLatency(owner: string, r: TradeReceipt) {
  if (!samples.some((s) => s.signature === r.signature))
    samples.push({
      owner,
      signature: r.signature,
      ms: r.timeToLandedMs,
      transport: r.transport,
      landedAt: r.landedAt,
    });
  if (samples.length > 1000) samples.shift();
}
export function latencyReport(owner: string) {
  const rows = samples.filter((s) => s.owner === owner),
    sorted = rows.map((s) => s.ms).sort((a, b) => a - b);
  const percentile = (p: number) =>
    sorted.length ? sorted[Math.ceil(sorted.length * p) - 1]! : null;
  return {
    scope: 'Current server process, authenticated wallet, last 1000 landed meme trades',
    measurement:
      'Broadcast start to confirmed websocket/status observation; excludes user signing and build',
    count: rows.length,
    p50Ms: percentile(0.5),
    p95Ms: percentile(0.95),
    samples: rows,
    status: rows.length ? 'measured' : 'No trades sent; landing latency unmeasured',
  };
}
