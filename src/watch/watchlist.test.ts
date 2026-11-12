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
const { setCacheIdentity } = await import('@/data/cache');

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

describe('the watchlist across accounts', () => {
  it("empties when the signed-in person changes or signs out, so nobody sees the last person's stars", async () => {
    setCacheIdentity('did:privy:alice');
    server = [{ kind: 'memes', market: BONK, venue: 'jupiter', name: 'BONK' }];
    await useWatchlist.getState().load(owner);
    expect(useWatchlist.getState().items).toHaveLength(1);
    setCacheIdentity('did:privy:bob');
    expect(useWatchlist.getState()).toMatchObject({ items: [], owner: undefined, loaded: false });
    await useWatchlist.getState().load(owner);
    setCacheIdentity(null);
    expect(useWatchlist.getState().items).toEqual([]);
  });

  it("does not show the first account's list when a second account asks while it is still loading", async () => {
    const other = 'Bq7mN2xR4vT8kL1pW6sD3eG9aH5uC2jF7yZ4nM8rK1tX';
    server = [{ kind: 'memes', market: BONK, venue: 'jupiter', name: 'BONK' }];
    const first = useWatchlist.getState().load(owner);
    server = [];
    await useWatchlist.getState().load(other);
    await first;
    expect(useWatchlist.getState()).toMatchObject({ owner: other, items: [], loaded: true });
  });
});
