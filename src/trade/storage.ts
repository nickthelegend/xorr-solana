import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useWatchlist } from '@/watch/watchlist';
const changed = new Set<() => void>();
/**
 * Meme order presets, and the saved memes. The saved memes are the meme entries of the account's watchlist
 * (`src/watch/watchlist.ts`, kept on the server since 2026-11-13), so a meme starred on the phone is starred on the
 * desktop too; the presets stay on this device.
 */
export function useMemePreferences() {
  const items = useWatchlist((s) => s.items);
  const watchLoaded = useWatchlist((s) => s.loaded);
  const watchError = useWatchlist((s) => s.error);
  const watchlist = useMemo(
    () => items.filter((w) => w.kind === 'memes').map((w) => w.market),
    [items],
  );
  const [presets, setPresets] = useState(['0.1', '0.5', '1']);
  const [ready, setReady] = useState(false),
    [error, setError] = useState<Error>();
  const generation = useRef(0);
  const load = useCallback(() => {
    let alive = true;
    const request = ++generation.current;
    AsyncStorage.multiGet(['xorr:v2:meme-presets'])
      .then((rows) => {
        if (!alive || generation.current !== request) return;
        if (rows[0]?.[1]) {
          const value: unknown = JSON.parse(rows[0][1]);
          if (
            !Array.isArray(value) ||
            value.length !== 3 ||
            !value.every((x) => typeof x === 'string' && /^\d+(\.\d{1,9})?$/.test(x) && +x > 0)
          )
            throw new Error('Invalid saved presets');
          setPresets(value);
        }
        setReady(true);
        setError(undefined);
      })
      .catch(() => {
        if (alive && generation.current === request)
          setError(new Error('Order presets could not be read.'));
      });
    return () => {
      alive = false;
    };
  }, []);
  useFocusEffect(load);
  useEffect(() => {
    let cancel: (() => void) | undefined;
    const refresh = () => {
      cancel?.();
      cancel = load();
    };
    changed.add(refresh);
    return () => {
      changed.delete(refresh);
      cancel?.();
    };
  }, [load]);
  return {
    watchlist,
    presets,
    ready,
    watchReady: watchLoaded,
    error,
    watchError,
    /** Star or unstar a meme; `name` is how the watchlist lists it. */
    toggle: async (mint: string, name?: string) => {
      await useWatchlist.getState().toggle({
        kind: 'memes',
        market: mint,
        venue: 'jupiter',
        name: (name ?? `${mint.slice(0, 4)}…${mint.slice(-4)}`).slice(0, 80),
      });
    },
    savePresets: async (next: string[]) => {
      if (next.length !== 3 || next.some((v) => !/^\d+(\.\d{1,9})?$/.test(v) || +v <= 0))
        throw new Error('Enter three positive SOL amounts with at most nine decimals.');
      await AsyncStorage.setItem('xorr:v2:meme-presets', JSON.stringify(next));
      setPresets(next);
      changed.forEach((refresh) => refresh());
    },
  };
}
