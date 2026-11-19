import { ApiUnavailable, readPublic } from "@/lib/xorr-api";
import type { VerifyAnswer } from "@/lib/live-types";

export const dynamic = "force-dynamic";

type Raw = {
  ok: boolean;
  anchorState: "none" | "verified" | "unfindable" | "mismatch";
  verdict: string;
  cluster?: { key?: string; rpcHost?: string } | string | null;
  chain: { ok: boolean; length: number; head: string };
  anchors?: { seq: number; status: string; signature: string; slot?: number | null; explorerUrl?: string | null }[];
};

/**
 * The listing's own verifier, run on demand: the executor recomputes the hash chain from genesis and reads its latest
 * anchors back from Solana (server/src/strategy-market/anchor.ts). This route only relays the answer.
 */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^ms_[A-Za-z0-9]{6,40}$/.test(id)) return Response.json({ error: "Not a strategy id" } satisfies VerifyAnswer, { status: 400 });
  try {
    const raw = await readPublic<Raw>(`/market/strategies/${id}/verify`, { ttlMs: 15_000, timeoutMs: 20_000 });
    const cluster = typeof raw.cluster === "string" ? raw.cluster : (raw.cluster?.key ?? null);
    const answer: VerifyAnswer = {
      ok: raw.ok,
      anchorState: raw.anchorState,
      verdict: raw.verdict,
      cluster,
      chain: raw.chain,
      anchors: (raw.anchors ?? []).slice(0, 3).map((a) => ({
        seq: a.seq,
        status: a.status,
        signature: a.signature,
        slot: a.slot ?? null,
        explorerUrl: a.explorerUrl ?? null,
      })),
      readAt: new Date().toISOString(),
    };
    return Response.json(answer, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const error = e instanceof ApiUnavailable ? e.message : "Unreadable answer from the verifier";
    return Response.json({ error } satisfies VerifyAnswer, { status: 503 });
  }
}
