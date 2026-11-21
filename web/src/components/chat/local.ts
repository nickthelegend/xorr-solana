"use client";
/**
 * What the chats screen remembers per browser (2026-11-21), as conveniences only: the chats you pinned to the top, and
 * the newest message you saw in each club (so a club with news shows a dot). Nothing here is shared or sent; with
 * storage blocked the list simply has no pins and no dots.
 */
import { useSyncExternalStore } from "react";
import type { ChatKey } from "@/lib/crew";

const PINS = "xorr:chats:pinned";
const READ = "xorr:chats:read";
const subs = new Set<() => void>();
const cache: { pins?: ChatKey[]; read?: Record<string, string> } = {};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked: kept for this page only.
  }
}
const emit = () => subs.forEach((f) => f());
const subscribe = (cb: () => void) => {
  subs.add(cb);
  return () => void subs.delete(cb);
};

const EMPTY_PINS: ChatKey[] = [];
const EMPTY_READ: Record<string, string> = {};

function pins(): ChatKey[] {
  if (typeof window === "undefined") return EMPTY_PINS;
  return (cache.pins ??= readJson<ChatKey[]>(PINS, []).filter((k) => typeof k === "string"));
}
function reads(): Record<string, string> {
  if (typeof window === "undefined") return EMPTY_READ;
  return (cache.read ??= readJson<Record<string, string>>(READ, {}));
}

export function usePins(): ChatKey[] {
  return useSyncExternalStore(subscribe, pins, () => EMPTY_PINS);
}
export function togglePin(key: ChatKey) {
  const now = pins();
  cache.pins = now.includes(key) ? now.filter((k) => k !== key) : [...now, key];
  writeJson(PINS, cache.pins);
  emit();
}

export function useReads(): Record<string, string> {
  return useSyncExternalStore(subscribe, reads, () => EMPTY_READ);
}
/** You have seen a club up to this message time. Only ever moves forward. */
export function markRead(crew: string, at: string) {
  const now = reads();
  if (now[crew] && Date.parse(now[crew]) >= Date.parse(at)) return;
  cache.read = { ...now, [crew]: at };
  writeJson(READ, cache.read);
  emit();
}
/** The first time the list sees a club, it counts as read up to its last message (never a made-up unread). */
export function seedReads(entries: readonly { crew: string; at: string }[]) {
  const now = reads();
  const fresh = entries.filter((e) => !now[e.crew]);
  if (!fresh.length) return;
  cache.read = { ...now, ...Object.fromEntries(fresh.map((e) => [e.crew, e.at])) };
  writeJson(READ, cache.read);
  emit();
}
