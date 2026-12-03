"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { Button, Failure, Skeleton, Tabs } from "@/components/ui";

type Stats = {
  cluster: string; complete: boolean; markets: number; uniqueTraderWallets: number | null; swaps: number | null;
  volumeUsdc: string | null; creatorFeesUsdc: string | null; observedAt: string; creator: string;
  history: { sampleSignatures: {signature: string; slot: number}[] };
};
export default function StatsPage() {
  const [cluster, setCluster] = useState<"mainnet-beta" | "devnet">("mainnet-beta");
  const state = useApi(`predict:stats:${cluster}`, () => api.get<Stats>(`/predict/stats?cluster=${cluster}`));
  const s = state.data?.cluster === cluster ? state.data : null;
  const currency = cluster === "devnet" ? "mUSDC" : "USDC";
  return <main className="mx-auto grid max-w-3xl gap-4">
    <header className="flex items-center justify-between gap-2"><h1 className="text-xl font-semibold">XORR Markets activity</h1>
      <Button kind="grey" onClick={state.reload}>Refresh</Button></header>
    <Tabs value={cluster} onChange={setCluster} items={[{ value:"mainnet-beta", label:"Mainnet" },{ value:"devnet", label:"Devnet" }]} />
    {state.error ? <Failure error={state.error} onRetry={state.reload} /> : !s ? <Skeleton className="h-52 rounded-panel" /> :
      <section className="grid gap-3 rounded-panel bg-panel p-4">
        <p className="text-xs text-mute">{s.complete ? "Complete history" : "Partial history"} · {new Date(s.observedAt).toLocaleString()}</p>
        <dl>{[["Markets",s.markets],["Trader wallets",s.uniqueTraderWallets],["Swaps",s.swaps],[`Volume (${currency})`,s.volumeUsdc],
          [`Creator fees (${currency})`,s.creatorFeesUsdc]].map(([name,value]) => <div key={name} className="flex min-h-11 items-center justify-between gap-2">
            <dt className="text-sm text-mute">{name}</dt><dd className="num">{value ?? "Unavailable"}</dd></div>)}</dl>
        {s.history.sampleSignatures.slice(0,5).map(row => <a key={row.signature} className="num flex min-h-11 items-center text-sm text-accent"
          href={`https://explorer.solana.com/tx/${row.signature}?cluster=${cluster}`} target="_blank" rel="noreferrer">Slot {row.slot} ↗</a>)}
      </section>}
  </main>;
}
