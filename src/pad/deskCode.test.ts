import { describe, expect, it } from 'vitest';
import { deskHost, parseDeskCode } from './deskCode';

describe('XORR Desktop pairing code', () => {
  it('reads <address>|<pad token> for an HTTPS desk and a loopback desk', () => {
    expect(parseDeskCode(' https://desk.tail1234.ts.net|abc123 ')).toEqual({ url: 'https://desk.tail1234.ts.net', token: 'abc123' });
    expect(parseDeskCode('http://127.0.0.1:8710|f00d')).toEqual({ url: 'http://127.0.0.1:8710', token: 'f00d' });
  });
  it('refuses a code without a token, and plain HTTP off loopback', () => {
    expect(() => parseDeskCode('https://desk.example')).toThrow(/pairing code/);
    expect(() => parseDeskCode('https://desk.example|')).toThrow(/pairing code/);
    expect(() => parseDeskCode('http://192.168.1.19:8710|abc')).toThrow(/HTTPS/);
  });
  it('shows the host', () => {
    expect(deskHost('http://127.0.0.1:8710')).toBe('127.0.0.1:8710');
  });
});
