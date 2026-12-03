"use client";
import Link from "next/link";
import { social } from "./social/api";
import { Failure, Skeleton } from "./ui";
import { price, signedUsd } from "@/lib/format";
import { useApi } from "@/lib/useApi";

export function PerpHoldings({ owner, venue }: { owner: string; venue: "phoenix" | "jupperps" }) {
  const book = useApi(`social:book:${venue}:${owner}`, () => social.venuePositions(venue, owner), { refreshMs: 15000 });
  return <section className="grid gap-2 px-4 py-3">
    <h3 className="text-sm font-semibold">{venue === "jupperps" ? "Jupiter Perps" : "Phoenix"}</h3>
    {book.error ? <Failure error={book.error} onRetry={book.reload} compact /> : !book.data ? <Skeleton className="h-11" />
      : book.data.positions.length === 0 ? <p className="text-xs text-mute">No open positions</p> : book.data.positions.map(p => {
        const q = new URLSearchParams({ side: p.side });
        const address = p.positionPubkey ?? p.publicKey ?? p.position;
        if (address) q.set("position", address);
        if (p.subaccountIndex != null) q.set("sub", String(p.subaccountIndex));
        return <Link key={p.market + q} href={`/position/${venue}/${encodeURIComponent(p.market)}?${q}`}
          className="flex min-h-11 flex-wrap items-center justify-between gap-2 text-sm">
          <strong>{p.market} · {p.side}</strong><span className="num text-xs text-mute">
            Entry {price(p.entryPrice)} · Mark {price(p.markPrice)} · Liq {price(p.liquidationPrice)}</span>
          <span className={p.unrealizedPnlUsd && p.unrealizedPnlUsd > 0 ? "num text-up" : "num"}>{signedUsd(p.unrealizedPnlUsd)}</span>
        </Link>;
      })}
  </section>;
}
