import { validateSettings, type PadSettings } from './settingsModel';

/**
 * XORR Desktop's pairing code (desk Connect → Link your phone): `<desk address>|<pad token>`. The address must be
 * HTTPS, or HTTP on loopback (a simulator on the desk's own Mac); `validateSettings` says which rule failed.
 */
export function parseDeskCode(input: string): PadSettings {
  const code = input.trim();
  const bar = code.lastIndexOf('|');
  if (bar <= 0 || bar === code.length - 1) throw new Error('Setup required: the pairing code from XORR Desktop');
  return validateSettings({ url: code.slice(0, bar).trim(), token: code.slice(bar + 1).trim() });
}

/** The desk's host for display ("desk.tailnet.ts.net", "127.0.0.1:8710"). */
export function deskHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
