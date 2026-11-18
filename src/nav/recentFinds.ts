/**
 * What you searched for and opened from search, kept on this phone only (2026-11-19, after Clashy v2's search): the
 * last six words and the last six things opened, newest first, each listed once. A per-device convenience: storage
 * that is unavailable or full simply leaves the lists empty.
 */
import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'xorr.find.recent.v1';
const MAX = 6;

export type Viewed = { key: string; title: string; sub?: string; href: string; params?: Record<string, string> };
type Recent = { searched: string[]; viewed: Viewed[] };
const EMPTY: Recent = { searched: [], viewed: [] };

let memory: Recent = EMPTY;
const listeners = new Set<(r: Recent) => void>();
let loaded = false;

async function load(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<Recent>) : null;
    if (parsed) {
      memory = {
        searched: Array.isArray(parsed.searched) ? parsed.searched.filter((s) => typeof s === 'string').slice(0, MAX) : [],
        viewed: Array.isArray(parsed.viewed) ? parsed.viewed.filter((v) => v && typeof v.key === 'string').slice(0, MAX) : [],
      };
      listeners.forEach((l) => l(memory));
    }
  } catch {
    // Nothing kept: the lists start empty.
  }
}

function save(next: Recent) {
  memory = next;
  listeners.forEach((l) => l(memory));
  AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => undefined);
}

/** Add to the front, drop the earlier copy, keep six. */
export function addFirst<T>(list: readonly T[], item: T, same: (a: T, b: T) => boolean): T[] {
  return [item, ...list.filter((x) => !same(x, item))].slice(0, MAX);
}

export function noteSearched(q: string) {
  const w = q.trim();
  if (w.length < 2) return;
  save({ ...memory, searched: addFirst(memory.searched, w, (a, b) => a.toLowerCase() === b.toLowerCase()) });
}
export function noteViewed(v: Viewed) {
  save({ ...memory, viewed: addFirst(memory.viewed, v, (a, b) => a.key === b.key) });
}
export function clearSearched() {
  save({ ...memory, searched: [] });
}
export function clearViewed() {
  save({ ...memory, viewed: [] });
}

export function useRecentFinds(): Recent {
  const [r, setR] = useState(memory);
  useEffect(() => {
    listeners.add(setR);
    void load();
    return () => {
      listeners.delete(setR);
    };
  }, []);
  return r;
}
