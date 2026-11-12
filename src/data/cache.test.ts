import { beforeEach, describe, expect, it } from 'vitest';
import { isPublicKey, prefetch, recall, remember, setCacheIdentity } from './cache';

/** The keys the screens use (grep `useCachedAsync(` in app/ and src/), one or two of each family. */
const PERSONAL = ['crews:mine', 'crews:feed', 'crews:discover:', 'crews:discover:alpha', 'crew:42', 'inbox:agent', 'inbox:alerts', 'trader:Fh3k', 'crews:leaders'];
const PUBLIC = ['xstocks', 'perps:all', 'perps:palette', 'perps:ref-quote:SOL', 'memes:palette', 'memes:trending:', 'chart:stocks:NVDAx:1D', 'asset:perps:phoenix:SOL::0', 'predict:pmamm:markets', 'predict:ours:xorr:devnet'];

const fill = () => {
  for (const k of [...PERSONAL, ...PUBLIC]) remember(k, { k });
};
const kept = (keys: string[]) => keys.filter((k) => recall(k) !== undefined);

beforeEach(() => {
  setCacheIdentity(null);
  setCacheIdentity('did:privy:alice');
});

describe('the screen cache across accounts', () => {
  it('sorts every key the screens use into public market data or this person', () => {
    for (const k of PUBLIC) expect(isPublicKey(k), k).toBe(true);
    for (const k of PERSONAL) expect(isPublicKey(k), k).toBe(false);
  });

  it("drops the last person's crews, inbox and profiles when someone else signs in, and keeps market data", () => {
    fill();
    setCacheIdentity('did:privy:bob');
    expect(kept(PERSONAL)).toEqual([]);
    expect(kept(PUBLIC)).toEqual(PUBLIC);
  });

  it('drops them on sign-out too', () => {
    fill();
    setCacheIdentity(null);
    expect(kept(PERSONAL)).toEqual([]);
    expect(kept(PUBLIC)).toEqual(PUBLIC);
  });

  it('keeps everything when the same person is reported again', () => {
    fill();
    setCacheIdentity('did:privy:alice');
    expect(kept(PERSONAL)).toEqual(PERSONAL);
  });

  it("does not keep an answer for the last person that lands after the switch", async () => {
    let answer: (v: unknown) => void = () => undefined;
    prefetch('crews:mine', () => new Promise((resolve) => (answer = resolve)));
    setCacheIdentity('did:privy:bob');
    answer({ crews: ['alice-only'] });
    await new Promise((r) => setTimeout(r, 0));
    expect(recall('crews:mine')).toBeUndefined();
  });
});
