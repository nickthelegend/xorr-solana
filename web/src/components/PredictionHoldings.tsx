"use client";

import Link from "next/link";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/useApi";
import { PositionActions } from "./PositionActions";
import { Failure, Skeleton } from "./ui";

type Holding = { market: string; name: string; quantity: string; claimable: boolean; position?: string };

export function PredictionHoldings({ venue, devnet, market, accepted }: {
  venue: "pmamm" | "jupiter"; devnet: boolean; market?: string; accepted: boolean;
}) {
  const { address } = useAuth();
  const state = useApi(address ? `prediction-holdings:${address}:${venue}:${devnet}:${accepted}` : null, async (): Promise<Holding[]> => {
    if (venue === "pmamm") {
      const r = await api.get<{ data: { market: string; name: string; yesRaw: string; noRaw: string; claimableUsdcRaw: string; lpSharesRaw: string }[] }>(
        devnet ? "/predict/ours/positions" : `/predict/pmamm/positions?owner=${address}`);
      return r.data.map(p => ({ ...p, quantity: `YES ${Number(p.yesRaw)/1e6} · NO ${Number(p.noRaw)/1e6}${BigInt(p.lpSharesRaw) ? " · LP" : ""}`, claimable: BigInt(p.claimableUsdcRaw) > 0n }));
    }
    const r = await api.get<{data: {pubkey: string; marketId: string; isYes: boolean; contractsMicro: string; claimable: boolean; claimed: boolean}[]}>(
      `/predict/jupiter/positions?owner=${address}`, accepted ? { "x-xorr-prediction-eligibility": "accepted" } : undefined);
    return r.data.map(p => ({ market: p.marketId, name: p.marketId, position: p.pubkey,
      quantity: `${p.isYes ? "YES" : "NO"} ${Number(p.contractsMicro)/1e6}`, claimable: p.claimable && !p.claimed }));
  }, { refreshMs: 30000 });
  const rows = state.data?.filter(p => !market || market === p.market);
  return <section className="grid gap-3 rounded-panel bg-panel p-4">
    <h2 className="text-sm font-semibold">Your holdings</h2>
    {state.error ? <Failure error={state.error} onRetry={state.reload} compact /> : !rows ? <Skeleton className="h-11" />
      : !rows.length ? <p className="text-xs text-mute">No holdings here</p> : rows.map(p => <div key={p.position ?? p.market} className="grid gap-2">
        <Link href={`/predict/${venue}/${encodeURIComponent(p.market)}${devnet ? "?source=xorr" : ""}`} className="grid min-h-11 items-center break-words text-sm">
          {p.name}<span className="num text-xs text-mute">{p.quantity}</span>
        </Link>
        {p.claimable && <PositionActions base={{ kind: "predict", venue, market: p.market, position: p.position, ...(devnet ? { cluster: "devnet" } : {}) }}
          actions={["claim"]} accepted={accepted} onDone={state.reload} />}
      </div>)}
  </section>;
}
