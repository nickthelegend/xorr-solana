/**
 * The desktop's own small state: whether the sidebar is folded and whether the command palette is open. Persisted like
 * the developer session (`AsyncStorage`, which is `localStorage` on the web), so a folded sidebar survives a reload.
 * The stars this used to keep moved to the account's watchlist on the server (`src/watch/watchlist.ts`, 2026-11-13),
 * which carries any left here up on its first read.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
type WebUi = {
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  palette: boolean;
  setPalette: (open: boolean) => void;
};

export const useWebUi = create<WebUi>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      palette: false,
      setPalette: (palette) => set({ palette }),
    }),
    {
      name: 'xorr:web-ui',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ sidebarCollapsed: s.sidebarCollapsed }),
    },
  ),
);
