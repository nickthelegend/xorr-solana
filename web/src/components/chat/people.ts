"use client";
/** Names and mascots for the wallets in a chat, read from their public profiles and cached per wallet (2026-11-21). */
import { useMemo } from "react";
import { social } from "@/components/social/api";
import type { Profile } from "@/lib/social";
import { useApiKeys } from "@/lib/useApi";

const PREFIX = "social:person:";

export function usePeople(wallets: readonly string[]): Map<string, Profile | null> {
  const keys = useMemo(() => [...new Set(wallets)].filter(Boolean).sort().map((w) => `${PREFIX}${w}`), [wallets]);
  const { snaps } = useApiKeys<Profile | null>(keys, (k) => social.person(k.slice(PREFIX.length)), { staleMs: 300_000 });
  return useMemo(() => {
    const out = new Map<string, Profile | null>();
    keys.forEach((k, i) => {
      const s = snaps[i];
      if (s && s.data !== undefined) out.set(k.slice(PREFIX.length), s.data);
    });
    return out;
  }, [keys, snaps]);
}
