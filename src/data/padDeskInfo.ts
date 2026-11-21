import type { PadSettings } from '../pad/settingsModel';

/** A pad the desk sees on one of its links (desk `GET /desk/link`). */
export type DeskPad = { device: string; link: string; firmware: string | null; secure: boolean; lastSeen: number | null };
/** What the linked desk reports about itself: its host name and the pads behind it. */
export type DeskInfo = { host: string; pads: DeskPad[]; checkedAt: number };

async function get(settings: PadSettings, path: string): Promise<Record<string, unknown>> {
  const response = await fetch(settings.url + path, {
    headers: { 'x-pad-token': settings.token },
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 401) throw new Error('Setup required: the desk refused this pairing code; copy a fresh one');
  if (!response.ok) throw new Error(`Setup required: the desk answered HTTP ${response.status}`);
  return (await response.json()) as Record<string, unknown>;
}

function pad(value: unknown): DeskPad | null {
  if (!value || typeof value !== 'object') return null;
  const p = value as Record<string, unknown>;
  if (typeof p.device !== 'string' || typeof p.link !== 'string') return null;
  const seen = typeof p.lastSeen === 'number' ? p.lastSeen : typeof p.lastSeen === 'string' ? Date.parse(p.lastSeen) : NaN;
  return {
    device: p.device,
    link: p.link,
    firmware: typeof p.firmware === 'string' ? p.firmware : null,
    secure: p.secure === true,
    lastSeen: Number.isFinite(seen) ? seen : null,
  };
}

/** Read the desk's name and its pads. Throws a "Setup required:" message when the desk cannot be read. */
export async function readDeskInfo(settings: PadSettings, now = Date.now): Promise<DeskInfo> {
  try {
    const [connection, link] = await Promise.all([get(settings, '/desk/connection'), get(settings, '/desk/link')]);
    const host = (connection.host as { name?: unknown } | undefined)?.name;
    const devices = Array.isArray(link.devices) ? link.devices : [];
    return {
      host: typeof host === 'string' && host ? host.replace(/\.local$/, '') : 'XORR Desktop',
      pads: devices.map(pad).filter((p): p is DeskPad => p !== null),
      checkedAt: now(),
    };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Setup required:')) throw error;
    throw new Error('Setup required: a reachable desk; check XORR Desktop is running');
  }
}
