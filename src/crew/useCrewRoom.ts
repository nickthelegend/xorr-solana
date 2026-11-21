/**
 * A crew room's state and its held-read loop (2026-11-13: moved out of `app/crew/[id]/index.tsx` so the phone's room and
 * the desktop's three-pane room run the same loop against the same server).
 *
 * The room holds one read open at a time and the server answers it the moment anything newer is posted. After a read
 * that brought messages the next one goes at once; only a failure or a fast empty answer pauses (`pace.ts`). Reads stop
 * while the app is in the background and when the room is left.
 *
 * Reactions (2026-11-21) ride the same loop: each read passes the reactions cursor the last one returned, and the answer
 * carries every message whose reactions changed since, so a 🔥 lands in every open room as fast as a message does.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { apiReason } from '@/data/apiError';
import { useCachedAsync } from '@/data/cache';
import { system } from '@/data/system';
import { shellApi } from '@/shell/api';
import { stickerPreview } from '@/stickers';
import { toggled } from '@/chat-thread/model';
import { callTitle, crewApi, type CrewCall, type CrewMessage } from './api';
import { RETRY_MS, turnPause } from './pace';

/** How long one read is held open waiting for a post. Under the server's cap and the client's read timeout. */
export const WAIT_S = 25;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One line saying what a message is, for a reply preview or the pinned banner. */
export function preview(m: {
  kind: CrewMessage['kind'] | null;
  text: string | null;
  call: CrewCall | null;
}) {
  if (m.kind === 'call' && m.call)
    return `Call: ${callTitle(m.call)}${m.text ? ` · ${m.text}` : ''}`;
  if (m.kind === 'sticker') return stickerPreview(m.text ?? '');
  return m.text ?? '';
}

export function useCrewRoom(id: string) {
  const detail = useCachedAsync(`crew:${id}`, () => crewApi.get(id), [id]);
  const [messages, setMessages] = useState<CrewMessage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<Error>();
  const [pinned, setPinned] = useState<CrewMessage | null>(null);
  const last = useRef(0);
  /** The reactions cursor the server last returned. */
  const rx = useRef<number | undefined>(undefined);

  // Live prices for call cards, from the lists Trade already keeps warm.
  const perps = useCachedAsync('perps:all', () => shellApi.allPerps(), []);
  const stocks = useCachedAsync('xstocks', () => system.xstocks(), []);
  const nowOf = useMemo(() => {
    const map = new Map<string, number>();
    for (const { row } of perps.data?.rows ?? [])
      if (row.markPrice != null) map.set(`perps:${row.market}`, row.markPrice);
    for (const r of stocks.data?.rows ?? [])
      if (r.price != null) map.set(`stocks:${r.symbol}`, r.price);
    return (call: CrewCall) => map.get(`${call.kind}:${call.market}`) ?? null;
  }, [perps.data, stocks.data]);

  /** One read: how many messages it brought, or null when it failed. With `wait`, the server holds it until a post. */
  const pull = useCallback(
    async (wait = 0): Promise<number | null> => {
      try {
        const r = await crewApi.messages(id, last.current || undefined, wait, rx.current);
        if (r.rx != null) rx.current = r.rx;
        const moved = new Map((r.reactions ?? []).map((x) => [x.messageId, x.reactions]));
        if (r.messages.length || moved.size) {
          if (r.messages.length) last.current = Math.max(last.current, r.messages.at(-1)!.id);
          setMessages((prev) => {
            const seen = new Set(prev.map((m) => m.id));
            const kept = moved.size ? prev.map((m) => (moved.has(m.id) ? { ...m, reactions: moved.get(m.id)! } : m)) : prev;
            return [...kept, ...r.messages.filter((m) => !seen.has(m.id))];
          });
        }
        if (r.pinned !== undefined) setPinned(r.pinned);
        setError(undefined);
        return r.messages.length + moved.size;
      } catch (e) {
        setError(e instanceof Error ? e : new Error('Messages unavailable'));
        return null;
      } finally {
        setLoaded(true);
      }
    },
    [id],
  );

  // One held read after another while the room is open and the app is in front; a failure waits before trying again.
  useEffect(() => {
    let alive = true;
    void (async () => {
      await pull();
      while (alive) {
        if (AppState.currentState !== 'active' || !last.current) {
          await sleep(RETRY_MS);
          if (alive && AppState.currentState === 'active') await pull();
          continue;
        }
        const t0 = Date.now();
        const got = await pull(WAIT_S);
        if (!alive) break;
        // Pauses only after a failure or a fast EMPTY answer; a read woken by a post is followed at once (pace.ts).
        const pause = turnPause(got, Date.now() - t0);
        if (pause) await sleep(pause);
      }
    })();
    return () => {
      alive = false;
    };
  }, [pull]);

  /** A message this client just posted, shown at once rather than on the next read. */
  const append = useCallback((m: CrewMessage) => {
    last.current = Math.max(last.current, m.id);
    setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
  }, []);

  /** Say something, optionally in reply. Throws a readable error when it was not sent. */
  const say = useCallback(
    async (text: string, replyTo?: number) => {
      try {
        const { message } = await crewApi.say(id, text, replyTo);
        append(message);
        return message;
      } catch (e) {
        throw new Error(apiReason(e) ?? (e instanceof Error ? e.message : 'Not sent'));
      }
    },
    [id, append],
  );

  /** Send a sticker by its `pack/slot` id, optionally in reply. */
  const sendSticker = useCallback(
    async (sticker: string, replyTo?: number) => {
      try {
        const { message } = await crewApi.sticker(id, sticker, replyTo);
        append(message);
        return message;
      } catch (e) {
        throw new Error(apiReason(e) ?? (e instanceof Error ? e.message : 'Not sent'));
      }
    },
    [id, append],
  );

  /**
   * Add or take back a reaction. Shown at once; the server's answer replaces the guess, and a refusal puts the message's
   * reactions back the way they were.
   */
  const react = useCallback(
    async (messageId: number, emoji: string, add: boolean) => {
      let before: CrewMessage['reactions'];
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId) return m;
          before = m.reactions;
          return { ...m, reactions: toggled(m.reactions ?? [], emoji, add) };
        }),
      );
      try {
        const r = add ? await crewApi.react(id, messageId, emoji) : await crewApi.unreact(id, messageId, emoji);
        setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions: r.reactions } : m)));
      } catch (e) {
        setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions: before } : m)));
        throw new Error(apiReason(e) ?? (e instanceof Error ? e.message : 'The reaction did not go through.'));
      }
    },
    [id],
  );

  /** Post a call (callers and the owner). */
  const postCall = useCallback(
    async (call: CrewCall) => {
      try {
        const { message } = await crewApi.call(id, call);
        append(message);
        return message;
      } catch (e) {
        throw new Error(
          apiReason(e) ?? (e instanceof Error ? e.message : 'The call was not posted.'),
        );
      }
    },
    [id, append],
  );

  /** Pin a message for the crew, or unpin with null. */
  const pin = useCallback(
    async (m: CrewMessage | null) => {
      await crewApi.pin(id, m?.id ?? null);
      setPinned(m);
    },
    [id],
  );

  /** Record a confirmed copy of a call against it, with the transaction's signature. */
  const recordCopy = useCallback(
    async (messageId: number, signature: string, sizeUsd: number | null) => {
      const r = await crewApi.copied(id, messageId, signature, sizeUsd);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, copyCount: r.copyCount, copiedByMe: true } : m,
        ),
      );
      return r;
    },
    [id],
  );

  return {
    detail,
    messages,
    loaded,
    error,
    setError,
    pinned,
    setPinned,
    nowOf,
    pull,
    append,
    say,
    sendSticker,
    react,
    postCall,
    pin,
    recordCopy,
    role: detail.data?.myRole ?? null,
  };
}
