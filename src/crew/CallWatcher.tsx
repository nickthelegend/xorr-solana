/**
 * Watches the crews you are in for new calls while the app is open: each new call pops a toast with View, and the
 * count of calls you have not opened lands on the Chats tab and the Home bell. Polls every 20 seconds, only while
 * signed in; the first read just sets the mark, so opening the app does not replay old calls as new.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { useAuth } from '@/auth/useAuth';
import { toast } from '@/ui/Toast';
import { callTitle, crewApi } from './api';

const POLL_MS = 20_000;
/** How recent a call must be to toast: a few polls' worth, so a slow poll still announces a real new call. */
const FRESH_MS = 5 * 60_000;
const SEEN_KEY = 'xorr:crew:seen-call';

export const useCrewUnread = create<{
  unread: number;
  seen: number;
  set: (n: number) => void;
  markSeen: (id: number) => void;
}>((set) => ({
  unread: 0,
  seen: 0,
  set: (n) => set({ unread: n }),
  markSeen: (id) => {
    set({ unread: 0, seen: id });
    void AsyncStorage.setItem(SEEN_KEY, String(id)).catch(() => undefined);
  },
}));

export function CallWatcher() {
  const { authenticated } = useAuth();
  useEffect(() => {
    if (!authenticated) return;
    let alive = true;
    let last = 0;
    let first = true;
    const tick = async () => {
      if (AppState.currentState !== 'active') return;
      try {
        if (first) {
          const stored = Number((await AsyncStorage.getItem(SEEN_KEY).catch(() => null)) ?? 0);
          const { calls } = await crewApi.feed();
          if (!alive) return;
          last = calls[0]?.id ?? 0;
          useCrewUnread.setState({
            seen: stored,
            unread: calls.filter((c) => c.id > stored).length,
          });
          first = false;
          return;
        }
        const { calls } = await crewApi.feed(last || undefined);
        if (!alive || !calls.length) return;
        last = calls[0]!.id;
        const seen = useCrewUnread.getState().seen;
        useCrewUnread.setState({
          unread: useCrewUnread.getState().unread + calls.filter((c) => c.id > seen).length,
        });
        const top = calls[0]!;
        // Only a call made just now is news (2026-11-19). Joining a crew brings its older calls into the feed with ids
        // above `last`; they still count as unread, but a toast saying "made a call" about one from yesterday is false.
        const fresh = Date.now() - Date.parse(top.createdAt) < FRESH_MS;
        if (top.call && fresh)
          toast.info(
            `${top.crew.name}: ${callTitle(top.call)}`,
            `${top.author.walletShort} made a call`,
            {
              label: 'View',
              onPress: () => router.push(`/crew/${top.crew.id}`),
            },
          );
      } catch {
        // A failed poll is silent here; the inbox and the room each show their own read failures.
      }
    };
    void tick();
    const t = setInterval(() => void tick(), POLL_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [authenticated]);
  return null;
}
