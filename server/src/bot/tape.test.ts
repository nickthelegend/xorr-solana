import { describe, expect, it } from 'vitest';
import { mentionsIn, type Mention } from './tape.js';
import { conversation, salvage, validateVoice } from './llm.js';

const known: Mention[] = [
  { symbol: 'SOL', kind: 'perps', market: 'SOL', venue: 'best' },
  { symbol: 'ETH', kind: 'perps', market: 'ETH', venue: 'best' },
  { symbol: 'GOOGLx', kind: 'stocks', market: 'GOOGLx', venue: 'jupiter' },
  { symbol: 'AAPLx', kind: 'stocks', market: 'AAPLx', venue: 'jupiter' },
  { symbol: 'SOL', kind: 'memes', market: 'mintSol', venue: 'jupiter' },
  { symbol: 'BONK', kind: 'memes', market: 'mintBonk', venue: 'jupiter' },
];

describe('mentionsIn', () => {
  it('finds whole-word tickers in the order the reply names them', () => {
    const m = mentionsIn('I would look at AAPLx first, then GOOGLx and $BONK.', known);
    expect(m.map((x) => x.symbol)).toEqual(['AAPLx', 'GOOGLx', 'BONK']);
  });
  it('never matches inside another word', () => {
    expect(mentionsIn('A solid method, nothing else.', known)).toEqual([]);
  });
  it('reads a major as the perp, not a meme with the same ticker', () => {
    expect(mentionsIn('SOL is holding up.', known)).toEqual([known[0]]);
  });
  it('caps at four', () => {
    const many = mentionsIn('SOL ETH GOOGLx AAPLx BONK', known);
    expect(many).toHaveLength(4);
  });
});

describe('salvage', () => {
  it('keeps the sentences that pass and drops the one that does not', () => {
    const out = salvage('I would look at GOOGLx first. It is the one to watch. AAPLx is rising too.');
    expect(out).toBe('I would look at GOOGLx first. AAPLx is rising too.');
    expect(validateVoice(out!).ok).toBe(true);
  });
  it('gives up when nothing of substance passes', () => {
    expect(salvage('Up 12% today. Two names.')).toBeNull();
    expect(salvage('Fine. 3x.')).toBeNull();
  });
});

describe('conversation', () => {
  it('starts with the person, alternates, and ends with the latest question', () => {
    const msgs = conversation(
      [
        { role: 'agent', text: 'Hello.' },
        { role: 'user', text: 'What is rising?' },
        { role: 'agent', text: 'GOOGLx.' },
        { role: 'agent', text: 'AAPLx too.' },
      ],
      'And falling?',
    );
    expect(msgs.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(msgs[1]!.content).toBe('GOOGLx.\n\nAAPLx too.');
    expect(msgs.at(-1)!.content).toBe('And falling?');
  });
});
