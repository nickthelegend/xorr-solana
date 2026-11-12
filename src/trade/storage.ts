import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
const changed = new Set<() => void>();
export function useMemePreferences() {
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [presets, setPresets] = useState(['0.1', '0.5', '1']);
  const [ready, setReady] = useState(false),
    [error, setError] = useState<Error>();
  const generation = useRef(0);
  const load = useCallback(() => {
    let alive = true;
    const request = ++generation.current;
    AsyncStorage.multiGet(['xorr:v2:meme-watchlist', 'xorr:v2:meme-presets'])
      .then((rows) => {
        if (!alive || generation.current !== request) return;
        if (rows[0]?.[1]) {
          const value: unknown = JSON.parse(rows[0][1]);
          if (!Array.isArray(value) || !value.every((x) => typeof x === 'string'))
            throw new Error('Invalid saved Watchlist');
          setWatchlist(value);
        }
        if (rows[1]?.[1]) {
          const value: unknown = JSON.parse(rows[1][1]);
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
          setError(new Error('Saved tokens and presets could not be read.'));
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
    error,
    toggle: async (mint: string) => {
      const next = watchlist.includes(mint)
        ? watchlist.filter((m) => m !== mint)
        : [...watchlist, mint];
      await AsyncStorage.setItem('xorr:v2:meme-watchlist', JSON.stringify(next));
      setWatchlist(next);
      changed.forEach((refresh) => refresh());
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
