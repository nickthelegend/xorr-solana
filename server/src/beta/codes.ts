/**
 * Invite codes as strings: how one is made, how a typed one is read back, and how a batch is written out.
 *
 * Pure, so the format is tested without a database. Ten characters from 31 that cannot be misread for each other (no
 * 0/O, 1/I/L), which is about 8 * 10^14 codes: guessing one at the redeem route's ten tries per ten minutes is not a
 * plan. Stored bare and shown as `ABCDE-FGHJK`, because a code read aloud or retyped from a screenshot is read in
 * halves.
 */
import { randomInt } from 'node:crypto';

export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 10;
const CODE_SHAPE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

export function newCode(): string {
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return out;
}

/**
 * A code as someone typed or pasted it, in the stored form, or null when it cannot be one.
 *
 * Case, spaces and dashes are forgiven; a letter that is not in the alphabet is not, because guessing which character
 * was meant would make two different codes the same.
 */
export function normalizeCode(input: string): string | null {
  const bare = input.toUpperCase().replace(/[\s-]/g, '');
  return CODE_SHAPE.test(bare) ? bare : null;
}

export function displayCode(code: string): string {
  return code.length === CODE_LENGTH ? `${code.slice(0, 5)}-${code.slice(5)}` : code;
}

/** One CSV cell, quoted when it has to be. A label is free text and may hold a comma. */
function cell(value: unknown): string {
  const s = value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: readonly string[], rows: readonly (readonly unknown[])[]): string {
  return [header, ...rows].map((r) => r.map(cell).join(',')).join('\n') + '\n';
}
