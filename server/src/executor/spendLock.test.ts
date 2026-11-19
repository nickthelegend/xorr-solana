import { describe, expect, it, vi } from 'vitest';

vi.mock('../db/index.js', () => ({ pool: { connect: vi.fn() } }));
const { withSpendLock, spendLockKey } = await import('./spendLock.js');

function fakeDb(unlockFails = false) {
  const calls: string[] = [];
  const client = {
    query: vi.fn(async (sql: string, _params?: unknown[]) => {
      calls.push(sql.includes('unlock') ? 'unlock' : 'lock');
      if (unlockFails && sql.includes('unlock')) throw new Error('connection lost');
      return { rows: [] };
    }),
    release: vi.fn((err?: Error) => calls.push(err ? 'release(broken)' : 'release')),
  };
  return { db: { connect: vi.fn(async () => client) } as never, client, calls };
}

describe('withSpendLock: one buy at a time per wallet', () => {
  it('locks the wallet, runs the buy, unlocks and hands the connection back', async () => {
    const { db, client, calls } = fakeDb();
    await expect(withSpendLock('w1', async () => { calls.push('run'); return 'filled'; }, db)).resolves.toBe('filled');
    expect(calls).toEqual(['lock', 'run', 'unlock', 'release']);
    expect(client.query.mock.calls[0]![1]).toEqual([spendLockKey('w1')]);
  });

  it('still unlocks and releases when the buy throws, and the error reaches the caller', async () => {
    const { db, calls } = fakeDb();
    await expect(withSpendLock('w1', async () => { throw new Error('quote failed'); }, db)).rejects.toThrow('quote failed');
    expect(calls).toEqual(['lock', 'unlock', 'release']);
  });

  it('drops a connection that could not unlock rather than reusing it with the lock still held', async () => {
    const { db, calls } = fakeDb(true);
    await withSpendLock('w1', async () => 'filled', db);
    expect(calls).toEqual(['lock', 'unlock', 'release(broken)']);
  });
});
