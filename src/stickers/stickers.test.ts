import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { STICKER_ID, backspace, jumboCount } from './text';

const ROOT = path.resolve(__dirname, '..', '..');
const spec = JSON.parse(fs.readFileSync(path.join(__dirname, 'spec.json'), 'utf8')) as {
  packs: { id: string; drop?: number[]; name: string; stickers: [string, string, string][] }[];
};
const gen = fs.readFileSync(path.join(__dirname, 'packs.gen.ts'), 'utf8');

describe('the sticker catalogue', () => {
  it('ships every kept slot of every pack in the spec, as a file, and nothing else', () => {
    const ids = [...gen.matchAll(/\{ id: '([a-z0-9]+\/\d{2})'/g)].map((m) => m[1]!);
    const expected: string[] = [];
    for (const p of spec.packs) {
      for (let n = 1; n <= p.stickers.length; n++) {
        if (p.drop?.includes(n)) continue;
        const slot = String(n).padStart(2, '0');
        const file = path.join(ROOT, 'assets/stickers', p.id, `${slot}.webp`);
        if (fs.existsSync(file)) expected.push(`${p.id}/${slot}`);
      }
    }
    expect(new Set(ids)).toEqual(new Set(expected));
    for (const id of ids) expect(id).toMatch(STICKER_ID);
  });

  it('carries no Clashy mascot packs', () => {
    expect(spec.packs.map((p) => p.id)).not.toContain('clashy');
    expect(spec.packs.map((p) => p.id)).not.toContain('magicblock');
    expect(fs.existsSync(path.join(ROOT, 'assets/stickers/clashy'))).toBe(false);
  });

  it('lists an xorr pack first whenever the catalogue has one', () => {
    const order = [...gen.matchAll(/^ {2}\{ id: '([a-z0-9]+)', name:/gm)].map((m) => m[1]!);
    const xorr = order.findIndex((id) => id.startsWith('xorr'));
    if (xorr >= 0) expect(xorr).toBe(0);
  });
});

describe('emoji text', () => {
  it('counts one to three emoji alone as jumbo, and anything with words as a normal message', () => {
    expect(jumboCount('🔥')).toBe(1);
    expect(jumboCount(' 😂😂 ')).toBe(2);
    expect(jumboCount('👍🏽🇺🇸❤️')).toBe(3);
    expect(jumboCount('🔥🔥🔥🔥')).toBe(0);
    expect(jumboCount('gm 🔥')).toBe(0);
    expect(jumboCount('')).toBe(0);
  });

  it('deletes a whole emoji, joins and skin tone included, the way a keyboard does', () => {
    expect(backspace('gm 👍🏽')).toBe('gm ');
    expect(backspace('hi 👨‍👩‍👧')).toBe('hi ');
    expect(backspace('abc')).toBe('ab');
  });
});
