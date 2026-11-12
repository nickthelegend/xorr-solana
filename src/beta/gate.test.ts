import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  betaRequired,
  cleanCode,
  clearBetaRequired,
  codeIn,
  feedbackProblem,
  formatCode,
  inviteMessage,
  isBetaRefusal,
  looksLikeCode,
  noteBetaRequired,
  openWhileGated,
  redeemProblem,
  resetBetaRequired,
  subscribeBetaRequired,
} from './gate';

afterEach(() => resetBetaRequired());

describe('the beta gate, as the app records it', () => {
  it('is one event however many screens meet it, and clears once', () => {
    const heard = vi.fn();
    subscribeBetaRequired(heard);
    noteBetaRequired();
    noteBetaRequired();
    expect(betaRequired()).toBe(true);
    expect(heard).toHaveBeenCalledTimes(1);
    clearBetaRequired();
    clearBetaRequired();
    expect(betaRequired()).toBe(false);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('is only ever the 403 the server sends for it', () => {
    expect(isBetaRefusal(403, { error: 'beta_required' })).toBe(true);
    expect(isBetaRefusal(403, { error: 'forbidden' })).toBe(false);
    expect(isBetaRefusal(401, { error: 'beta_required' })).toBe(false);
    expect(isBetaRefusal(403, undefined)).toBe(false);
  });

  it('leaves the code screen, feedback, status and the legal pages open', () => {
    for (const p of ['/beta', '/feedback?from=%2Fbeta', '/service-status', '/legal/terms']) expect(openWhileGated(p)).toBe(true);
    for (const p of ['/', '/you', '/betas', '/invite', '/trade']) expect(openWhileGated(p)).toBe(false);
  });
});

describe('a typed code', () => {
  it('is cleaned the way the server reads it and shown in halves', () => {
    expect(cleanCode(' abcde-fghjk ')).toBe('ABCDEFGHJK');
    expect(formatCode('abcdefghjk')).toBe('ABCDE-FGHJK');
    expect(formatCode('abc')).toBe('ABC');
    expect(looksLikeCode('abcde fghjk')).toBe(true);
    expect(looksLikeCode('ABCDE-FGHJ0')).toBe(false); // zero is not in the alphabet
    expect(looksLikeCode('ABCDE')).toBe(false);
  });

  it('is found inside a pasted message', () => {
    expect(codeIn('Join me on XORR, my code is abcde-fghjk ok')).toBe('ABCDEFGHJK');
    expect(codeIn('MNPQRSTUVW')).toBe('MNPQRSTUVW');
    expect(codeIn('nothing to see')).toBeUndefined();
  });

  it('names each refusal the server can give', () => {
    expect(redeemProblem(404, { error: 'invalid_code' })).toBe('invalid');
    expect(redeemProblem(400, { error: 'invalid_code' })).toBe('invalid');
    expect(redeemProblem(409, { error: 'code_used_up' })).toBe('used_up');
    expect(redeemProblem(410, { error: 'code_expired' })).toBe('expired');
    expect(redeemProblem(410, { error: 'code_revoked' })).toBe('revoked');
    expect(redeemProblem(429, { error: 'rate_limited' })).toBe('too_many');
    expect(redeemProblem(500, { error: 'boom' })).toBe('other');
  });

  it('is the one thing in the invite message that matters', () => {
    expect(inviteMessage('ABCDEFGHJK')).toContain('ABCDE-FGHJK');
  });
});

describe('feedback', () => {
  it('needs words, and no more than 2,000 characters of them', () => {
    expect(feedbackProblem('   ')).toBe('Write something first.');
    expect(feedbackProblem('x'.repeat(2001))).toMatch(/2,000/);
    expect(feedbackProblem(`  ${'x'.repeat(2000)}  `)).toBeUndefined();
  });
});
