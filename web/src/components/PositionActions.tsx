"use client";

import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { describe } from "@/lib/errors";
import { execute } from "@/lib/execute";
import type { Prepared } from "@/lib/types";
import { xorr } from "@/lib/xorr";
import { Button } from "./ui";

export const actionLabels = {
  close: "Close position", tpsl: "Edit TP / SL", deposit: "Add collateral", withdraw: "Withdraw collateral",
  "lp-deposit": "Add liquidity", "lp-withdraw": "Withdraw all LP shares", "redeem-pair": "Redeem pairs", claim: "Claim winnings",
};
type Action = keyof typeof actionLabels;

export function PositionActions({ base, actions, accepted = false, onDone }: {
  base: Record<string, unknown>; actions: Action[]; accepted?: boolean; onDone: () => void;
}) {
  const auth = useAuth();
  const [action, choose] = useState<Action | null>(null);
  const [amount, setAmount] = useState("");
  const [tp, setTp] = useState("");
  const [sl, setSl] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [review, setReview] = useState<{ key: string; prepared: Prepared } | null>(null);
  const sized = action === "deposit" || action === "withdraw" || action === "lp-deposit" || action === "redeem-pair";
  const unit = action === "redeem-pair" ? "YES / NO pairs" : base.cluster === "devnet" ? "mUSDC" : "USDC";
  const order = { ...base, action, amount: sized ? amount : "1", slippageBps: 100,
    ...(base.kind === "perps" ? { leverage: 1 } : {}),
    ...(action === "tpsl" ? { takeProfit: tp ? Number(tp) : undefined, stopLoss: sl ? Number(sl) : undefined } : {}) };
  const key = JSON.stringify([auth.address, order, accepted]);
  const prepared = review?.key === key ? review.prepared : null;
  const valid = (!sized || (/^\d+(\.\d{1,6})?$/.test(amount) && Number(amount) > 0))
    && (action !== "tpsl" || (!!(tp || sl) && [tp, sl].every(v => !v || Number.isFinite(+v) && +v > 0)));
  async function submit() {
    if (!action || !valid || busy || auth.cannotSign) return;
    setBusy(true);
    setNotice("");
    try {
      if (!prepared) {
        const result = await xorr.prepare(order, accepted);
        if ("requiresClaim" in result && result.requiresClaim === false) {
          setNotice("The venue settles this holding automatically.");
          return;
        }
        if (result.signWith !== auth.address) throw new Error("Wallet changed. Review again.");
        setReview({ key, prepared: result });
      } else {
        setReview(null);
        const result = await execute(prepared, auth, accepted);
        setNotice(result.kind === "landed" ? `Confirmed · ${result.signature}` : result.message);
        choose(null);
        onDone();
      }
    } catch (error) { setNotice(describe(error).detail); } finally { setBusy(false); }
  }
  const field = (name: string, value: string, change: (v: string) => void) =>
    <label className="grid gap-1 text-xs text-mute">{name}<input inputMode="decimal" value={value}
      onChange={e => { setReview(null); change(e.target.value); }} disabled={busy}
      className="num h-11 min-w-0 rounded-xl bg-raise px-3 text-base text-ink" /></label>;
  return <div className="grid gap-3">
    <div className="flex flex-wrap gap-2">{actions.map(a => <Button key={a} kind={action === a ? "primary" : "grey"} disabled={busy}
      onClick={() => { choose(a); setReview(null); setNotice(""); setAmount(""); setTp(""); setSl(""); }}>{actionLabels[a]}</Button>)}</div>
    {action && <>
      {sized && field(unit, amount, setAmount)}
      {action === "tpsl" && <div className="grid grid-cols-2 gap-2">{field("Take profit ($)", tp, setTp)}{field("Stop loss ($)", sl, setSl)}</div>}
      <Button disabled={!!auth.cannotSign || busy || !valid} onClick={() => void submit()}>
        {busy ? "Working…" : prepared ? `Sign · ${actionLabels[action]}` : "Review"}
      </Button>
      {auth.cannotSign && <p className="text-xs text-mute">{auth.cannotSign}</p>}
    </>}
    {notice && <p role="status" className="break-words text-xs text-ink-2 [overflow-wrap:anywhere]">{notice}</p>}
  </div>;
}
