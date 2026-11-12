/**
 * The watchlist (2026-11-13): the markets a person starred, in their order, kept on the server so the phone and the
 * desktop show the same list (`GET/PUT /watchlist/items`).
 *
 * Before this the desktop kept its stars in the browser and the phone kept saved memes in AsyncStorage, so a star on a
 * laptop never reached the phone. The first read for an account with an empty server list carries those local lists
 * up once, so nobody loses what they had starred.
 *
 * Writes are optimistic: the star fills at once, the whole list is saved, and a refused save puts the list back and
 * says so. Nothing here is money; every price beside an item is read live where it is drawn.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect } from 'react';
import { create } from 'zustand';
import { me, type WatchItem, type WatchKind } from '@/data/me';
import { NotSignedIn } from '@/data/apiError';
import { onIdentityChange } from '@/data/cache';
import { toast } from '@/ui/Toast';

export type { WatchItem, WatchKind };

export const watchKey = (w: Pick<WatchItem, 'kind' | 'market'>) => `${w.kind}:${w.market}`;

type State = {
  items: WatchItem[];
  /** The account the list was read for; a different signed-in wallet reads again. */
  owner?: string;
  loaded: boolean;
  loading: boolean;
  error?: Error;
  load: (owner: string | undefined, force?: boolean) => Promise<void>;
  has: (w: Pick<WatchItem, 'kind' | 'market'>) => boolean;
  toggle: (w: WatchItem) => Promise<boolean>;
  remove: (w: Pick<WatchItem, 'kind' | 'market'>) => Promise<void>;
  /** Move an item up (-1) or down (+1) one place. */
  move: (w: Pick<WatchItem, 'kind' | 'market'>, by: -1 | 1) => Promise<void>;
};

/** What this device starred before the list moved to the server: the desktop's stars and the phone's saved memes. */
async function localStars(): Promise<WatchItem[]> {
  const out: WatchItem[] = [];
  try {
    const [web, memes] = await AsyncStorage.multiGet(['xorr:web-ui', 'xorr:v2:meme-watchlist']);
    const desk = web?.[1] ? (JSON.parse(web[1]) as { state?: { watchlist?: WatchItem[] } }) : null;
    for (const w of desk?.state?.watchlist ?? []) {
      if (w && ['stocks', 'memes', 'perps'].includes(w.kind) && w.market && w.venue && w.name)
        out.push({ kind: w.kind, market: w.market, venue: w.venue, name: w.name.slice(0, 80) });
    }
    const mints = memes?.[1] ? (JSON.parse(memes[1]) as unknown) : [];
    if (Array.isArray(mints))
      for (const m of mints)
        if (typeof m === 'string' && !out.some((w) => w.kind === 'memes' && w.market === m))
          out.push({ kind: 'memes', market: m, venue: 'jupiter', name: `${m.slice(0, 4)}…${m.slice(-4)}` });
  } catch {
    // A local list that cannot be read is not carried up; the server's list stands.
  }
  return out.slice(0, 60);
}

/**
 * Whether this device's stars were already offered to the server. The legacy lists are never written again and never
 * cleared (the desktop's key also holds the sidebar), so without this an emptied list was refilled from them on every
 * launch.
 */
const CARRIED_KEY = 'xorr:v2:watchlist-carried';

async function carried(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(CARRIED_KEY)) === '1';
  } catch {
    return false;
  }
}

async function markCarried(): Promise<void> {
  await AsyncStorage.setItem(CARRIED_KEY, '1').catch(() => undefined);
}

export const useWatchlist = create<State>()((set, get) => {
  /** Save `next`, keeping `prev` to put back if the server refuses. */
  async function save(next: WatchItem[], prev: WatchItem[]) {
    set({ items: next });
    try {
      const { items } = await me.saveWatchlist(next);
      set({ items, error: undefined });
    } catch (e) {
      set({ items: prev });
      toast.error('Watchlist not saved', e instanceof Error ? e.message : undefined);
      throw e;
    }
  }
  return {
    items: [],
    loaded: false,
    loading: false,
    async load(owner, force = false) {
      if (!owner) {
        set({ items: [], owner: undefined, loaded: false, loading: false, error: undefined });
        return;
      }
      const s = get();
      if (s.owner === owner && (s.loading || (!force && s.loaded))) return;
      // Another account's list is never shown while this one's is read, and its read in flight is ignored when it lands.
      set(s.owner === owner ? { loading: true } : { items: [], loaded: false, error: undefined, loading: true, owner });
      try {
        let { items } = await me.watchlist();
        // Once per device: after the first read the server's list is the list, so one the person emptied stays empty.
        if (!items.length && !(await carried())) {
          const local = await localStars();
          if (local.length) items = (await me.saveWatchlist(local)).items;
        }
        await markCarried();
        if (get().owner === owner) set({ items, loaded: true, loading: false, error: undefined });
      } catch (e) {
        if (get().owner !== owner) return;
        set({
          loading: false,
          loaded: e instanceof NotSignedIn,
          error: e instanceof NotSignedIn ? undefined : (e as Error),
        });
      }
    },
    has: (w) => get().items.some((x) => watchKey(x) === watchKey(w)),
    async toggle(w) {
      const prev = get().items;
      const on = prev.some((x) => watchKey(x) === watchKey(w));
      await save(on ? prev.filter((x) => watchKey(x) !== watchKey(w)) : [...prev, w].slice(-60), prev);
      return !on;
    },
    async remove(w) {
      const prev = get().items;
      await save(
        prev.filter((x) => watchKey(x) !== watchKey(w)),
        prev,
      );
    },
    async move(w, by) {
      const prev = get().items;
      const i = prev.findIndex((x) => watchKey(x) === watchKey(w));
      const j = i + by;
      if (i < 0 || j < 0 || j >= prev.length) return;
      const next = prev.slice();
      [next[i], next[j]] = [next[j]!, next[i]!];
      await save(next, prev);
    },
  };
});

/** A sign-out or another account empties the list at once; the next screen that shows it reads the new account's. */
onIdentityChange(() => {
  useWatchlist.setState({ items: [], owner: undefined, loaded: false, loading: false, error: undefined });
});

/**
 * The list for a screen that shows it: asks for a read when the screen opens, which does nothing once the account's
 * list is loaded and tries again after a read that failed (a server restart, a dropped connection).
 */
export function useWatchlistRead(address: string | undefined) {
  useEffect(() => {
    void useWatchlist.getState().load(address);
  }, [address]);
}
