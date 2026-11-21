/**
 * The count on Home's chat bubble (2026-11-21): unread messages in your clubs and direct conversations, leaving out
 * the ones you muted (`GET /chats/unread`). Read when Home comes into view, again whenever the crew watcher sees a new
 * call (`src/crew/CallWatcher.tsx`), and every half minute while Home is open. Signed out, or unread, it is no count.
 */
import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { useCachedAsync } from '@/data/cache';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useCrewUnread } from '@/crew/CallWatcher';
import { chatsApi } from './api';

const EVERY_MS = 30_000;

export function useChatsBadge(): number {
  const calls = useCrewUnread((s) => s.unread);
  const read = useCachedAsync('chats:unread', () => chatsApi.unread(), [calls]);
  useFreshOnReturn(read);
  const { refreshIfStale } = read;
  useFocusEffect(
    useCallback(() => {
      const t = setInterval(refreshIfStale, EVERY_MS);
      return () => clearInterval(t);
    }, [refreshIfStale]),
  );
  return read.error ? 0 : (read.data?.unread ?? 0);
}
