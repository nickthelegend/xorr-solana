"use client";
/**
 * The Quick Buy amount and which preset is active (P1-P3), remembered on this device. The presets themselves start from
 * the server's `/memes/presets` (`buySol`) and can be edited here because the server says they are editable.
 */
import { useSyncExternalStore } from "react";

export type QuickBuy = { preset: 0 | 1 | 2; amounts: [string, string, string] | null };

const KEY = "xorr:web:quick-buy";
const subs = new Set<() => void>();
const DEFAULT: QuickBuy = { preset: 0, amounts: null };
let cached: { raw: string | null; value: QuickBuy } = { raw: null, value: DEFAULT };

function read(): QuickBuy {
  if (typeof window === "undefined") return DEFAULT;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    raw = null;
  }
  if (raw === cached.raw) return cached.value;
  let value = DEFAULT;
  try {
    const p = raw ? (JSON.parse(raw) as Partial<QuickBuy>) : {};
    value = {
      preset: p.preset === 1 || p.preset === 2 ? p.preset : 0,
      amounts: Array.isArray(p.amounts) && p.amounts.length === 3 ? (p.amounts.map(String) as QuickBuy["amounts"]) : null,
    };
  } catch {
    value = DEFAULT;
  }
  cached = { raw, value };
  return value;
}

export function setQuickBuy(patch: Partial<QuickBuy>) {
  const next = { ...read(), ...patch };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    cached = { raw: JSON.stringify(next), value: next };
  }
  subs.forEach((f) => f());
}

export function useQuickBuy(): QuickBuy {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => void subs.delete(cb);
    },
    read,
    () => DEFAULT,
  );
}

/** The active amount in SOL: the person's edited preset, else the server's, else nothing. */
export function activeAmount(q: QuickBuy, server: string[] | undefined): string | null {
  const list = q.amounts ?? (server && server.length >= 3 ? (server.slice(0, 3) as [string, string, string]) : null);
  return list ? list[q.preset] ?? null : null;
}
