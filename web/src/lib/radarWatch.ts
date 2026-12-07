"use client";
// MIT · Copyright (c) 2026 Nivesh Gajengi
/**
 * Radar's watchlist (2026-12-07), kept in this browser: the saved tokens (with the liquidity they had when saved, the
 * baseline for the liquidity rule), the alerts already shown, and the Telegram link code. No account needed.
 */
import { useSyncExternalStore } from "react";
import type { RadarRow } from "./radar";

export type WatchedToken = { mint: string; symbol: string; name: string; imageUrl: string | null; liquidityAtSave: number | null; savedAt: string };
export type FiredAlert = { key: string; mint: string; symbol: string; rule: string; text: string; at: string };
type State = { items: WatchedToken[]; feed: FiredAlert[]; code: string | null };

const KEY = "xorr:radar:watch:v1";
const EMPTY: State = { items: [], feed: [], code: null };
const subs = new Set<() => void>();
let state: State | null = null;

function read(): State {
  if (state) return state;
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = window.localStorage.getItem(KEY);
    state = raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<State>) } : EMPTY;
  } catch {
    state = EMPTY;
  }
  return state;
}

function write(next: State) {
  state = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage full or blocked: the list still works for this visit
  }
  for (const f of subs) f();
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    state = null;
    for (const f of subs) f();
  });
}

export function useWatchlist(): State {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
    read,
    () => EMPTY,
  );
}

export function isWatched(mint: string): boolean {
  return read().items.some((i) => i.mint === mint);
}

export function toggleWatch(r: Pick<RadarRow, "mint" | "symbol" | "name" | "imageUrl" | "liquidityUsd">) {
  const s = read();
  if (s.items.some((i) => i.mint === r.mint)) return write({ ...s, items: s.items.filter((i) => i.mint !== r.mint) });
  if (s.items.length >= 20) return;
  write({ ...s, items: [{ mint: r.mint, symbol: r.symbol, name: r.name, imageUrl: r.imageUrl, liquidityAtSave: r.liquidityUsd, savedAt: new Date().toISOString() }, ...s.items] });
}

/** Alerts not shown in the last 6 hours, added to the feed (newest first, 30 kept); returns the new ones. */
export function takeFresh(alerts: Omit<FiredAlert, "key" | "at">[], now = Date.now()): FiredAlert[] {
  const s = read();
  const fresh = alerts
    .map((a) => ({ ...a, key: `${a.mint}:${a.rule}`, at: new Date(now).toISOString() }))
    .filter((a) => !s.feed.some((f) => f.key === a.key && now - Date.parse(f.at) < 6 * 3_600_000));
  if (fresh.length) write({ ...s, feed: [...fresh, ...s.feed].slice(0, 30) });
  return fresh;
}

/** The random code that links this browser's list to a Telegram chat (made once, kept). */
export function telegramCode(): string {
  const s = read();
  if (s.code) return s.code;
  const code = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  write({ ...s, code });
  return code;
}

export const watchItems = (items: WatchedToken[]) => items.map((i) => ({ mint: i.mint, liquidityAtSave: i.liquidityAtSave }));
