"use client";
/**
 * Copying a call (2026-11-21). Copy opens the web's own ticket prefilled with the call's market and side; the trade is
 * sent from your wallet exactly as any other. While a copy is open, the room reads your fills (`GET /trade/fills`) every
 * few seconds and, once a fill on that market and side lands after you pressed Copy, records it as your copy with its
 * real signature (`POST /crews/:id/messages/:mid/copies`). Nothing is recorded without a landed fill, and closing the
 * ticket stops the watch a minute later, so a later trade on the same market is never taken for the copy. A copy started
 * from a prediction (whose ticket is its own page) is kept in this tab's session, so the room picks it up again when
 * you come back to it.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { copyFill, copySizeUsd } from "@/lib/crew";
import { ApiError, describe } from "@/lib/errors";
import type { CrewCall } from "@/lib/types";
import { xorr } from "@/lib/xorr";
import { chat } from "./api";

type Pending = { crew: string; mid: number; call: CrewCall; since: number; until: number };
export type CopyState =
  | { state: "watching"; since: number }
  | { state: "recorded"; signature: string }
  | { state: "failed"; detail: string };

const KEY = "xorr:chat:pending-copies";
/** How long a started copy waits for its fill. */
export const COPY_WINDOW_MS = 15 * 60_000;
const POLL_MS = 4_000;

function stored(): Pending[] {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? (v as Pending[]) : [];
  } catch {
    return [];
  }
}
function store(list: Pending[]) {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Session storage blocked: the copy is watched while this room stays open.
  }
}

export function useCopies(crew: string, onRecorded: (mid: number, copyCount: number) => void) {
  const [pending, setPending] = useState<Pending[]>(() =>
    typeof window === "undefined" ? [] : stored().filter((p) => p.crew === crew && Date.now() < p.until),
  );
  const [states, setStates] = useState<Record<number, CopyState>>(() =>
    Object.fromEntries(pending.map((p) => [p.mid, { state: "watching", since: p.since } as CopyState])),
  );
  const recorded = useRef(onRecorded);
  useEffect(() => {
    recorded.current = onRecorded;
  });

  const settle = useCallback((mid: number, next: CopyState) => {
    setStates((s) => ({ ...s, [mid]: next }));
    setPending((list) => {
      const left = list.filter((p) => p.mid !== mid);
      store([...stored().filter((p) => p.crew !== crew || p.mid !== mid)]);
      return left;
    });
  }, [crew]);

  const start = useCallback(
    (mid: number, call: CrewCall) => {
      const since = Date.now();
      const p = { crew, mid, call, since, until: since + COPY_WINDOW_MS };
      setPending((list) => [...list.filter((x) => x.mid !== mid), p]);
      store([...stored().filter((x) => x.crew !== crew || x.mid !== mid), p]);
      setStates((s) => ({ ...s, [mid]: { state: "watching", since: p.since } }));
    },
    [crew],
  );

  useEffect(() => {
    if (!pending.length) return;
    let alive = true;
    const tick = async () => {
      let fills;
      try {
        fills = (await xorr.fills()).fills;
      } catch {
        return; // A missed read is asked again on the next tick.
      }
      for (const p of pending) {
        if (!alive) return;
        if (Date.now() > p.until) {
          // The ticket was closed (or the window ran out) without a fill: nothing to record.
          setStates((s) => {
            const next = { ...s };
            delete next[p.mid];
            return next;
          });
          setPending((list) => list.filter((x) => x.mid !== p.mid));
          store(stored().filter((x) => x.crew !== crew || x.mid !== p.mid));
          continue;
        }
        // A fill can land a moment before the click is stored; five seconds of grace.
        const f = copyFill(fills, p.call, p.since - 5_000);
        if (!f) continue;
        try {
          const r = await chat.recordCopy(p.crew, p.mid, f.signature, copySizeUsd(f));
          recorded.current(p.mid, r.copyCount);
          settle(p.mid, { state: "recorded", signature: f.signature });
        } catch (e) {
          const code = e instanceof ApiError ? (e.body as { error?: string } | undefined)?.error : undefined;
          if (code === "already_copied" || code === "signature_used") settle(p.mid, { state: "recorded", signature: f.signature });
          else settle(p.mid, { state: "failed", detail: describe(e).detail });
        }
      }
    };
    void tick();
    const t = setInterval(() => void tick(), POLL_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [pending, settle, crew]);

  /**
   * The ticket was closed: keep watching a minute longer for a fill already sent (fills are written a moment after they
   * land), then stop, so a later trade on the same market is never taken for this copy.
   */
  const linger = useCallback(
    (mid: number, ms = 60_000) => {
      const until = Date.now() + ms;
      setPending((list) => list.map((p) => (p.mid === mid ? { ...p, until: Math.min(p.until, until) } : p)));
      store(stored().map((p) => (p.crew === crew && p.mid === mid ? { ...p, until: Math.min(p.until, until) } : p)));
    },
    [crew],
  );

  return { states, start, linger };
}
