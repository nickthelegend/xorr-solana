"use client";
/**
 * Small view preferences remembered on this device (the chosen timeframe, a scope): per-viewer conveniences only, so
 * a blocked or empty localStorage just means the default. Never anything that must persist.
 */
import { useCallback, useSyncExternalStore } from "react";

const subs = new Set<() => void>();
const memory = new Map<string, string>();

function read(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(`xorr:web:${key}`) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

export function usePref<T extends string>(key: string, fallback: T, allowed: readonly T[]): [T, (v: T) => void] {
  const raw = useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => void subs.delete(cb);
    },
    () => read(key),
    () => null,
  );
  const value = raw != null && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
  const set = useCallback(
    (v: T) => {
      memory.set(key, v);
      try {
        window.localStorage.setItem(`xorr:web:${key}`, v);
      } catch {
        // Private mode or blocked storage: kept for this session only.
      }
      subs.forEach((f) => f());
    },
    [key],
  );
  return [value, set];
}

/** Whether a media query matches, for rendering one layout instead of both. False on the server. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
