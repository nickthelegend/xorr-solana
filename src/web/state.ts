/**
 * The desktop's own small state: whether the sidebar is folded, whether the command palette is open, and the markets
 * starred from the terminal. Persisted like the developer session (`AsyncStorage`, which is `localStorage` on the web),
 * so a folded sidebar and a watchlist survive a reload. Nothing here is money: the watchlist is a list of market keys,
 * and every price shown beside them is read live.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Kind } from '@/trade/model';

export type WatchKey = {
  kind: Exclude<Kind, 'predict'>;
  market: string;
  venue: string;
  name: string;
};

export const watchId = (w: Pick<WatchKey, 'kind' | 'market'>) => `${w.kind}:${w.market}`;

type WebUi = {
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  palette: boolean;
  setPalette: (open: boolean) => void;
  watchlist: WatchKey[];
  toggleWatch: (w: WatchKey) => void;
};

export const useWebUi = create<WebUi>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      palette: false,
      setPalette: (palette) => set({ palette }),
      watchlist: [],
      toggleWatch: (w) =>
        set((s) => ({
          watchlist: s.watchlist.some((x) => watchId(x) === watchId(w))
            ? s.watchlist.filter((x) => watchId(x) !== watchId(w))
            : [...s.watchlist, w].slice(-40),
        })),
    }),
    {
      name: 'xorr:web-ui',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ sidebarCollapsed: s.sidebarCollapsed, watchlist: s.watchlist }),
    },
  ),
);
