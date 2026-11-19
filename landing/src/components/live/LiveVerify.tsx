"use client";

import { useState } from "react";
import type { StrategiesAnswer, VerifyAnswer } from "@/lib/live-types";
import { timeUtc } from "@/components/live/useJson";

type State =
  | { step: "idle" }
  | { step: "finding" }
  | { step: "verifying"; title: string }
  | { step: "done"; title: string; id: string; answer: Extract<VerifyAnswer, { ok: boolean }> }
  | { step: "failed"; message: string };

/**
 * Runs the Strategy Market's public verifier on the top listing, from the home page: the executor recomputes the
 * listing's hash chain from genesis and reads its anchors back from Solana. What it answers is shown as it is.
 */
export function LiveVerify() {
  const [state, setState] = useState<State>({ step: "idle" });

  const run = async () => {
    setState({ step: "finding" });
    try {
      const list = (await (await fetch("/api/strategies?limit=1", { cache: "no-store" })).json()) as StrategiesAnswer;
      if ("error" in list) return setState({ step: "failed", message: `the Strategy Market did not answer (${list.error})` });
      const top = list.strategies[0];
      if (!top) return setState({ step: "failed", message: "no strategy is listed right now" });
      setState({ step: "verifying", title: top.title });
      const answer = (await (await fetch(`/api/strategies/${top.id}/verify`, { cache: "no-store" })).json()) as VerifyAnswer;
      if ("error" in answer) return setState({ step: "failed", message: `the verifier did not answer (${answer.error})` });
      setState({ step: "done", title: top.title, id: top.id, answer });
    } catch {
      setState({ step: "failed", message: "this page could not reach the site's live routes" });
    }
  };

  const busy = state.step === "finding" || state.step === "verifying";
  return (
    <div className="mt-5" aria-live="polite">
      {state.step === "done" ? (
        <div className="rounded-[16px] bg-black/50 p-4">
          <p className="flex items-center gap-2 text-[14.5px] font-semibold text-ink">
            <span
              aria-hidden
              className={`grid size-5 place-items-center rounded-full text-[12px] ${state.answer.ok ? "bg-accent text-accent-ink" : "bg-raise text-ink"}`}
            >
              {state.answer.ok ? "✓" : "!"}
            </span>
            {state.answer.ok ? "Verified just now" : "Not verified"}: {state.title}
          </p>
          <p className="mt-2 text-[13.5px] leading-[1.55] text-ink/65">{state.answer.verdict}</p>
          <p className="mt-2 break-all text-[12px] text-ink/40">
            head {state.answer.chain.head.slice(0, 20)}… · anchor {state.answer.anchorState}
            {state.answer.cluster ? ` · ${state.answer.cluster}` : ""} · {timeUtc(state.answer.readAt)}
          </p>
          <a href={`/strategies#${state.id}`} className="mt-1 inline-flex min-h-11 items-center text-[13.5px] font-semibold text-accent hover:text-accent-hover">
            See the listing →
          </a>
        </div>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={run}
            disabled={busy}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-accent px-5 text-[14px] font-semibold text-accent-ink transition-[background-color,transform] hover:bg-accent-hover active:scale-[0.97] disabled:opacity-80"
          >
            {busy ? <span aria-hidden className="size-3.5 animate-spin rounded-full border-2 border-accent-ink/30 border-t-accent-ink" /> : null}
            {state.step === "finding" ? "Finding the top listing…" : state.step === "verifying" ? "Recomputing the chain…" : "Verify a live record now"}
          </button>
          {state.step === "failed" ? (
            <p className="text-[13px] text-ink/55">Could not verify: {state.message}.</p>
          ) : (
            <p className="text-[12.5px] text-ink/40">Runs the public verifier on the top listing.</p>
          )}
        </div>
      )}
    </div>
  );
}
