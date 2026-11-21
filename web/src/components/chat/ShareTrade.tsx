"use client";
/**
 * Share a trade: the paperclip's one item (2026-11-21). Pick a market from the live lists, a side, leverage for a
 * perp and a line of why; the entry is the market's live price at the moment you post, and a market with no live price
 * cannot be called. Owners and callers post calls (the server refuses anyone else), as the web's `CallComposer`.
 */
import { useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { TokenAvatar, cx } from "@/components/ui";
import { describe } from "@/lib/errors";
import { price } from "@/lib/format";
import { matches, type Kind } from "@/lib/markets";
import type { CrewCall, CrewMessage } from "@/lib/types";
import { useAllRows, usePerps } from "@/lib/useMarkets";
import { xorr } from "@/lib/xorr";

const KINDS: { value: Kind; label: string }[] = [
  { value: "perps", label: "Perps" },
  { value: "stocks", label: "xStocks" },
  { value: "memes", label: "Memes" },
];

export function ShareTrade({ crew, onPosted, onClose }: { crew: string; onPosted: (m: CrewMessage) => void; onClose: () => void }) {
  const { rows, loading } = useAllRows();
  const perps = usePerps();
  const [kind, setKind] = useState<Kind>("perps");
  const [q, setQ] = useState("");
  const [market, setMarket] = useState<string | null>(null);
  const [side, setSide] = useState<"long" | "short" | "buy" | "sell">("long");
  const [leverage, setLeverage] = useState(3);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const options = useMemo(() => rows.filter((r) => r.kind === kind && matches(r, q)).slice(0, 12), [rows, kind, q]);
  const picked = rows.find((r) => r.kind === kind && r.market === market) ?? null;
  const perp = perps.data?.rows.find((r) => r.row.market === market);
  const maxLev = perp?.row.maxLeverage ?? 50;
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
    <div className="chat-rise mb-2 overflow-hidden rounded-[18px] bg-[#141417] shadow-[0_12px_40px_rgba(0,0,0,0.5)]">
      <div className="flex items-center gap-2 border-b border-white/[0.06] px-3 py-2">
        <span className="text-[14px] font-semibold">Share a trade</span>
        <span className="ml-2 flex gap-1">
          {KINDS.map((k) => (
            <button
              key={k.value}
              type="button"
              onClick={() => {
                setKind(k.value);
                setMarket(null);
                setSide(k.value === "perps" ? "long" : "buy");
              }}
              className={cx("h-7 rounded-full px-2.5 text-[12px] font-medium transition-colors", kind === k.value ? "bg-white/[0.1] text-ink" : "text-mute hover:text-ink")}
            >
              {k.label}
            </button>
          ))}
        </span>
        <button type="button" onClick={onClose} aria-label="Close" className="ml-auto flex h-8 w-8 items-center justify-center rounded-full text-mute hover:bg-white/5 hover:text-ink">
          <Icon name="close" size={15} />
        </button>
      </div>
      {!picked ? (
        <div className="p-2">
          <label className="mb-1 flex h-9 items-center gap-2 rounded-full bg-white/[0.06] px-3 text-mute focus-within:text-ink">
            <Icon name="search" size={14} />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a market" className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-faint" />
          </label>
          <div className="chat-scroll grid max-h-[220px] grid-cols-2 gap-0.5 overflow-y-auto">
            {loading && options.length === 0
              ? Array.from({ length: 6 }, (_, i) => <span key={i} className="skeleton m-1 h-9 rounded-[10px]" />)
              : options.map((o) => (
                  <button key={o.market} type="button" onClick={() => setMarket(o.market)} className="flex items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-left hover:bg-white/[0.05]">
                    <TokenAvatar src={o.image} name={o.symbol} size={26} />
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{o.symbol}</span>
                    <span className="num text-[12px] text-mute">{price(o.price)}</span>
                  </button>
                ))}
            {!loading && options.length === 0 && <p className="col-span-2 px-2 py-3 text-[12px] text-faint">No listed market matches</p>}
          </div>
        </div>
      ) : (
        <div className="space-y-2.5 p-3">
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={() => setMarket(null)} className="flex min-w-0 items-center gap-2 rounded-full bg-white/[0.06] py-1 pl-1 pr-3 text-[13px] hover:bg-white/[0.09]">
              <TokenAvatar src={picked.image} name={picked.symbol} size={24} />
              <span className="truncate font-semibold">{picked.symbol}</span>
              <span className="num text-mute">{price(picked.price)}</span>
            </button>
            <span className="ml-auto grid grid-cols-2 gap-1 rounded-full bg-white/[0.05] p-1">
              {sides.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSide(s)}
                  className={cx("h-7 rounded-full px-3 text-[12px] font-semibold capitalize transition-colors", side === s ? (s === "long" || s === "buy" ? "bg-up text-black" : "bg-down text-white") : "text-mute hover:text-ink")}
                >
                  {s === "long" ? "Buy" : s === "short" ? "Sell" : s}
                </button>
              ))}
            </span>
          </div>
          {kind === "perps" && (
            <label className="flex items-center gap-3 text-[12px] text-mute">
              Leverage
              <input type="range" min={1} max={maxLev} value={leverage} onChange={(e) => setLeverage(Number(e.target.value))} className="flex-1 accent-white" />
              <span className="num w-10 text-right text-[13px] font-semibold text-ink">{leverage}×</span>
            </label>
          )}
          <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder="Why (optional)" className="h-9 w-full rounded-full bg-white/[0.06] px-3.5 text-[13px] outline-none placeholder:text-faint focus:bg-white/[0.08]" />
          {problem && <p className="text-[12px] text-down">{problem}</p>}
          <button
            type="button"
            disabled={busy || picked.price == null}
            onClick={() => void post()}
            className="press flex h-10 w-full items-center justify-center rounded-full bg-btn text-[14px] font-semibold text-btn-ink hover:bg-btn-hover disabled:opacity-45"
          >
            {busy ? "Posting…" : picked.price == null ? "No live price" : `Call at ${price(picked.price)}`}
          </button>
        </div>
      )}
    </div>
  );
}
