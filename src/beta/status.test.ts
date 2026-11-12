import { describe, expect, it } from 'vitest';
import { chainWords, checkedAgo, headline, plainPart, versionWords } from './status';

const dep = (name: string, status: string, critical: boolean) => ({ name, status, critical, ms: 3, detail: 'x' });

describe('system status in plain words', () => {
  it('names each part for what it does', () => {
    expect(plainPart(dep('postgres', 'up', true))).toMatchObject({ title: 'Accounts and history', words: 'Working', tone: 'up' });
    expect(plainPart(dep('gas', 'degraded', false))).toMatchObject({ title: 'Transaction fees', words: 'Partly working' });
    expect(plainPart(dep('rpc', 'down', true))).toMatchObject({ words: 'Not working', critical: true });
    expect(plainPart(dep('newthing', 'up', false)).title).toBe('Newthing');
  });

  it('leads with one sentence that names what is wrong', () => {
    expect(headline({ status: 'up', dependencies: [dep('postgres', 'up', true)] }).title).toBe('Everything is working');
    const partly = headline({ status: 'degraded', dependencies: [dep('postgres', 'up', true), dep('pyth', 'degraded', false)] });
    expect(partly).toMatchObject({ tone: 'degraded', title: 'Mostly working' });
    expect(partly.detail).toBe('Slow or partly down: stock prices. The rest works.');
    const down = headline({ status: 'down', dependencies: [dep('postgres', 'down', true), dep('rpc', 'down', true)] });
    expect(down.detail).toBe('Not working: accounts and history, network connection. Your funds stay in your own wallet.');
  });

  it('says the chain, the version and the check time as a person would', () => {
    expect(chainWords('solana-mainnet')).toBe('Solana');
    expect(chainWords('solana-localnet')).toBe('Solana local test network');
    expect(chainWords(undefined)).toBe('Not reported');
    expect(versionWords('abcdef1234')).toBe('abcdef1');
    expect(versionWords(null)).toBe('Not recorded');
    expect(checkedAgo(0, 4_000)).toBe('Just now');
    expect(checkedAgo(0, 30_000)).toBe('30 seconds ago');
    expect(checkedAgo(0, 61_000)).toBe('1 minute ago');
  });
});
