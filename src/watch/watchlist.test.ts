import { beforeEach, describe, expect, it, vi } from 'vitest';

/** This device's storage, as `AsyncStorage` would hold it. */
const local = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => local.get(k) ?? null,
    setItem: async (k: string, v: string) => void local.set(k, v),
    removeItem: async (k: string) => void local.delete(k),
    multiGet: async (keys: string[]) => keys.map((k) => [k, local.get(k) ?? null]),
  },
}));

/** The account's list on the server, read and written the way `GET/PUT /watchlist/items` do. */
let server: { kind: string; market: string; venue: string; name: string }[] = [];
vi.mock('@/data/me', () => ({
  me: {
    watchlist: vi.fn(async () => ({ items: server.slice() })),
    saveWatchlist: vi.fn(async (items: typeof server) => {
      server = items.slice();
      return { items: server.slice() };
    }),
  },
}));
vi.mock('@/ui/Toast', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { useWatchlist } = await import('./watchlist');

const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const owner = 'Fh3kX8ZcV2mJ5yH9rLpQ4tB7nW1sD6eG3aK8uC2vR5xT';

beforeEach(() => {
  local.clear();
  server = [];
  useWatchlist.setState({ items: [], owner: undefined, loaded: false, loading: false, error: undefined });
});

describe('the watchlist, carried up from this device', () => {
  it('carries the stars this device kept up to an account with an empty list', async () => {
    local.set('xorr:v2:meme-watchlist', JSON.stringify([BONK]));
    await useWatchlist.getState().load(owner);
    expect(server.map((w) => w.market)).toEqual([BONK]);
    expect(useWatchlist.getState().items.map((w) => w.market)).toEqual([BONK]);
  });

  it('does it once: a list the person emptied stays empty the next time the app opens', async () => {
    local.set('xorr:v2:meme-watchlist', JSON.stringify([BONK]));
    await useWatchlist.getState().load(owner);
    await useWatchlist.getState().remove({ kind: 'memes', market: BONK });
    expect(server).toEqual([]);

    // The app opens again: a fresh store, the same device.
    useWatchlist.setState({ items: [], owner: undefined, loaded: false, loading: false, error: undefined });
    await useWatchlist.getState().load(owner);
    expect(server).toEqual([]);
    expect(useWatchlist.getState().items).toEqual([]);
  });

  it('carries nothing over an account that already has a list, and not later once that list is emptied', async () => {
    local.set('xorr:v2:meme-watchlist', JSON.stringify([BONK]));
    server = [{ kind: 'stocks', market: 'NVDAx', venue: 'jupiter', name: 'NVIDIA' }];
    await useWatchlist.getState().load(owner);
    expect(server.map((w) => w.market)).toEqual(['NVDAx']);

    await useWatchlist.getState().remove({ kind: 'stocks', market: 'NVDAx' });
    useWatchlist.setState({ items: [], owner: undefined, loaded: false, loading: false, error: undefined });
    await useWatchlist.getState().load(owner);
    expect(server).toEqual([]);
  });
});
