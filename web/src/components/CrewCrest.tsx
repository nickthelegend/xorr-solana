/**
 * A crew's crest on the web (2026-11-19): the same eight glass shields as the phone (assets/art/crests), picked by the
 * same FNV-1a hash of the crew's name, so a crew wears one crest on every screen of both apps.
 */
import { cx } from "./ui";

const CRESTS = ["star", "flame", "bolt", "crown", "wave", "moon", "leaf", "diamond"] as const;

/** FNV-1a over the string's code units, as the phone's `identityHash` (src/ui/Identity.tsx). */
function hash(value: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function crewCrest(name: string): (typeof CRESTS)[number] {
  return CRESTS[hash(name.trim().toLowerCase()) % CRESTS.length]!;
}

export function CrewCrest({ name, size = 28, className }: { name: string; size?: number; className?: string }) {
  return (
    <img
      src={`/art/crests/${crewCrest(name)}.png`}
      alt=""
      width={size}
      height={size}
      className={cx("shrink-0 select-none object-contain", className)}
      style={{ width: size, height: size }}
      draggable={false}
    />
  );
}
