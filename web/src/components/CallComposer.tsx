"use client";
/**
 * Post a call to the crew (owners and callers; the server refuses anyone else). As the Expo app's
 * `src/crew/CallComposer.tsx`: pick a market from the live lists, a side, leverage for a perp and a line of why; the
 * entry is the market's live price at the moment of the call, and a market with no live price cannot be called.
 */
import { useMemo, useState } from "react";
import { describe } from "@/lib/errors";
import { price } from "@/lib/format";
import { matches, type Kind } from "@/lib/markets";
import type { CrewCall, CrewMessage } from "@/lib/types";
import { useAllRows, usePerps } from "@/lib/useMarkets";
import { xorr } from "@/lib/xorr";
import { Button, Tabs, TokenAvatar, cx } from "./ui";

export function CallComposer({ crew, onPosted, onClose }: { crew: string; onPosted: (m: CrewMessage) => void; onClose: () => void }) {
  const { rows } = useAllRows();
  const perps = usePerps();
  const [kind, setKind] = useState<Kind>("perps");
  const [q, setQ] = useState("");
  const [market, setMarket] = useState<string | null>(null);
  const [side, setSide] = useState<"long" | "short" | "buy" | "sell">("long");
  const [leverage, setLeverage] = useState(3);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const options = useMemo(() => rows.filter((r) => r.kind === kind && matches(r, q)).slice(0, 8), [rows, kind, q]);
  const picked = rows.find((r) => r.kind === kind && r.market === market) ?? null;
  const perp = perps.data?.rows.find((r) => r.row.market === market);
  const sides = kind === "perps" ? (["long", "short"] as const) : (["buy", "sell"] as const);

  async function post() {
    if (!picked || picked.price == null) return;
    setBusy(true);
    setProblem(null);
    const call: CrewCall = {
      kind,
      market: picked.market,
      venue: kind === "perps" ? perp?.venues[0] ?? "phoenix" : "jupiter",
      side,
      entryPrice: picked.price,
      ...(kind === "perps" ? { leverage } : {}),
      ...(note.trim() ? { note: note.trim().slice(0, 200) } : {}),
    };
    try {
      const r = await xorr.crewCall(crew, call);
      onPosted(r.message);
      onClose();
    } catch (e) {
      setProblem(describe(e).detail);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-2 space-y-2 rounded-[8px] border border-line-strong bg-raise p-3">
      <div className="flex items-center gap-2">
        <span className="text-[12px] font-semibold">Post a call</span>
        <Tabs
          kind="pill"
          value={kind}
          onChange={(k) => {
            setKind(k);
            setMarket(null);
            setSide(k === "perps" ? "long" : "buy");
          }}
          items={[{ value: "perps", label: "Perps" }, { value: "stocks", label: "xStocks" }, { value: "memes", label: "Memes" }]}
        />
        <button type="button" onClick={onClose} className="ml-auto text-[12px] text-mute hover:text-ink">
          Cancel
        </button>
      </div>
      {!picked ? (
        <>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a market" className="h-9 w-full rounded-md border border-line-strong bg-bg px-3 text-[13px] outline-none focus:border-lavender" />
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {options.map((o) => (
              <button key={o.market} type="button" onClick={() => setMarket(o.market)} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] hover:bg-white/5">
                <TokenAvatar src={o.image} name={o.symbol} size={22} />
                <span className="min-w-0 flex-1 truncate font-medium">{o.symbol}</span>
                <span className="num text-mute">{price(o.price)}</span>
              </button>
            ))}
            {options.length === 0 && <p className="px-2 py-1.5 text-[12px] text-faint">No listed market matches.</p>}
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setMarket(null)} className="flex items-center gap-2 rounded-md border border-line-strong px-2 py-1 text-[12px]">
            <TokenAvatar src={picked.image} name={picked.symbol} size={18} /> {picked.symbol} <span className="num text-mute">{price(picked.price)}</span>
          </button>
          {sides.map((s) => (
            <button key={s} type="button" onClick={() => setSide(s)} className={cx("h-7 rounded-md px-2.5 text-[12px] font-semibold capitalize", side === s ? (s === "long" || s === "buy" ? "bg-up/20 text-up" : "bg-down/20 text-down") : "text-mute hover:text-ink")}>
              {s}
            </button>
          ))}
          {kind === "perps" && (
            <label className="flex items-center gap-1.5 text-[12px] text-mute">
              Leverage
              <input type="number" min={1} max={perp?.row.maxLeverage ?? 50} value={leverage} onChange={(e) => setLeverage(Math.max(1, Math.min(perp?.row.maxLeverage ?? 50, Number(e.target.value) || 1)))} className="num h-7 w-14 rounded-md border border-line-strong bg-bg px-2 text-ink outline-none" />
            </label>
          )}
          <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder="Why (optional)" className="h-7 min-w-[160px] flex-1 rounded-md border border-line-strong bg-bg px-2 text-[12px] outline-none focus:border-lavender" />
          <Button size="sm" disabled={busy || picked.price == null} onClick={() => void post()}>
            {busy ? "Posting…" : picked.price == null ? "No live price" : `Call at ${price(picked.price)}`}
          </Button>
        </div>
      )}
      {problem && <p className="text-[12px] text-down">{problem}</p>}
    </div>
  );
}
