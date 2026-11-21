import { describe, expect, it } from 'vitest';
import type { ChatClub, ChatDm, LastMessage } from './api';
import { agentRow, clubLine, clubRow, countLabel, dmRow, folderUnread, inFolder, matches, ordered } from './rows';

const me = 'CsHK7Qw42HK6HEKGtvziRGscRSsbkWQ5sW4kCKeY91Mx';

function last(over: Partial<LastMessage>): LastMessage {
  return {
    id: 1,
    kind: 'text',
    text: 'gm',
    call: null,
    createdAt: '2026-11-21T10:00:00.000Z',
    sender: { isMe: false, name: 'Kai', agent: null },
    ...over,
  };
}

function club(over: Partial<ChatClub>): ChatClub {
  return {
    id: 'c1',
    name: 'SOL Majors',
    handle: 'sol_majors',
    privacy: 'public',
    role: 'member',
    memberCount: 4,
    agentCount: 0,
    unread: 0,
    unreadCalls: 0,
    pinnedAt: null,
    muted: false,
    last: null,
    createdAt: '2026-11-12T10:00:00.000Z',
    ...over,
  };
}

function dm(over: Partial<ChatDm>): ChatDm {
  return {
    wallet: '3HykJLU2fMJu2wMGjvXenbDRG19BNtgrpF1emahQnW1N',
    name: '3Hyk…nW1N',
    handle: null,
    avatar: null,
    last: { kind: 'text', body: 'Stop at 71.5', at: '2026-11-21T09:00:00.000Z', fromMe: false },
    unread: 2,
    pinnedAt: null,
    muted: false,
    ...over,
  };
}

describe('a club’s last line', () => {
  it('names the sender and reads a call as the call', () => {
    const call = { kind: 'perps', market: 'SOL', venue: 'drift', side: 'buy', leverage: 3, entryPrice: 140 } as const;
    expect(clubLine(last({ kind: 'call', call: { ...call } }), me)).toEqual({ who: 'Kai', text: 'BUY SOL 3×', isCall: true });
  });

  it('calls a sticker a sticker, your own words yours, and an agent by its name', () => {
    expect(clubLine(last({ kind: 'sticker', text: 'perps/01' })).text).toBe('Sticker');
    expect(clubLine(last({ sender: { isMe: true, name: 'Dev', agent: null } })).who).toBe('You');
    const agent = { id: 'a', name: 'Momentum Scout', art: 'momentum-scout' };
    expect(clubLine(last({ sender: { isMe: false, name: 'Momentum Scout', agent } })).who).toBe('Momentum Scout');
  });

  it('says a join line about you as You, with no sender', () => {
    expect(clubLine(last({ kind: 'system', text: 'CsHK…91Mx joined' }), me)).toEqual({ who: null, text: 'You joined', isCall: false });
  });
});

describe('the list', () => {
  const a = clubRow(club({ id: 'a', last: last({ createdAt: '2026-11-21T08:00:00.000Z' }) }));
  const b = dmRow(dm({}));
  const c = clubRow(club({ id: 'c', pinnedAt: '2026-11-20T00:00:00.000Z', last: last({ createdAt: '2026-11-01T00:00:00.000Z' }) }));
  const d = clubRow(club({ id: 'd', pinnedAt: '2026-11-21T00:00:00.000Z' }));

  it('puts pinned rows first in the order they were pinned, then the newest message first', () => {
    expect(ordered([a, b, c, d]).map((r) => r.key)).toEqual(['club:c', 'club:d', 'dm:3HykJLU2fMJu2wMGjvXenbDRG19BNtgrpF1emahQnW1N', 'club:a']);
  });

  it('sorts each row into its folder, the XORR agent among the agents', () => {
    const agent = agentRow({ agent: 'Momentum Scout', unread: 1 }, undefined);
    expect(inFolder(a, 'clubs')).toBe(true);
    expect(inFolder(b, 'clubs')).toBe(false);
    expect(inFolder(b, 'dms')).toBe(true);
    expect(inFolder(agent, 'agents')).toBe(true);
    expect(inFolder(agent, 'all')).toBe(true);
  });

  it('counts unread per folder without the muted rows', () => {
    const loud = clubRow(club({ id: 'x', unread: 3 }));
    const quiet = clubRow(club({ id: 'y', unread: 5, muted: true }));
    expect(folderUnread([loud, quiet, b], 'all')).toBe(5);
    expect(folderUnread([loud, quiet, b], 'clubs')).toBe(3);
  });

  it('finds a row by its name, its handle or its last line', () => {
    expect(matches(a, 'majors')).toBe(true);
    expect(matches(a, 'sol_maj')).toBe(true);
    expect(matches(b, '71.5')).toBe(true);
    expect(matches(b, 'nvda')).toBe(false);
  });

  it('caps a count at 99+', () => {
    expect(countLabel(7)).toBe('7');
    expect(countLabel(140)).toBe('99+');
  });
});
