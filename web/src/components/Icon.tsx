/** XORR's own line icons: a 24-unit grid, 1.6 stroke, round joins. Decorative unless given a label. */
import type { SVGProps } from "react";

const PATHS = {
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm9 2-4.2-4.2",
  x: "M5 4h3.5L19 20h-3.5L5 4Zm13.5 0-5.6 6.4M5.5 20l5.6-6.4",
  telegram: "M21 4 3 11.2l5.6 2L18 7.5l-7.2 7.2.4 5.3 3-3.6 4.6 3.4L21 4Z",
  discord: "M8 7.2a13 13 0 0 1 8 0l1.6 1.1 1.6 7.4c-1.5 1.3-3.4 2.1-4.2 2.3l-.9-1.6M8 7.2 6.4 8.3 4.8 15.7c1.5 1.3 3.4 2.1 4.2 2.3l.9-1.6M9.6 12.6h.01M14.4 12.6h.01",
  swap: "M7 7h12l-3-3m3 13H5l3 3",
  holders: "M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6.5 8a6.5 6.5 0 0 1 13 0",
  wallet: "M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3M4 7.5V17a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1v-9H6.5A2.5 2.5 0 0 1 4 7.5Zm12.5 5.5h.01",
  star: "m12 4 2.4 5 5.4.7-4 3.8 1 5.4L12 16.3 7.2 19l1-5.4-4-3.8 5.4-.7L12 4Z",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Zm4 4a2 2 0 0 0 4 0",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0",
  settings:
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7.5 7.5 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.5 7.5 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.5 7.5 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z",
  chart: "M4 19h16M6 15l4-4 3 3 5-6",
  flame: "M12 21c3.5 0 6-2.4 6-5.8 0-3.7-3-5.6-4-9.2-2.2 1.6-3 3.6-3 5.5-1-.6-1.7-1.6-2-2.8C7.5 10.5 6 12.6 6 15.2 6 18.6 8.5 21 12 21Z",
  history: "M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4m4-1v5l3 2",
  filter: "M4 6h16l-6 7v5l-4 2v-7L4 6Z",
  copy: "M9 9h10v10H9zM5 15V5h10",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  close: "M6 6l12 12M18 6 6 18",
  chat: "M5 18.5V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8l-3 2.5Z",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-9-9h18M12 3c2.5 2.6 3.6 5.6 3.6 9s-1.1 6.4-3.6 9c-2.5-2.6-3.6-5.6-3.6-9S9.5 5.6 12 3Z",
  plus: "M12 5v14M5 12h14",
  users: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 9a6 6 0 0 1 12 0m1-9a3 3 0 1 0-1.5-5.6M21 20a5 5 0 0 0-4-4.9",
  bolt: "M13 3 5 13.5h6L10 21l8-10.5h-6L13 3Z",
  trophy: "M8 4h8v5a4 4 0 0 1-8 0V4Zm0 2H5a3 3 0 0 0 3 4m8-4h3a3 3 0 0 1-3 4m-4 3v4m-4 3h8l-1-3H9l-1 3Z",
  arrowUpRight: "M7 17 17 7M8 7h9v9",
  chevronDown: "m6 9 6 6 6-6",
  chevronRight: "m9 6 6 6-6 6",
  chevronLeft: "m15 6-6 6 6 6",
  logout: "M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 8l-4 4 4 4M6 12h10",
  refresh: "M20 11a8 8 0 0 0-14.3-4.3L4 9m0-5v5h5m-5 4a8 8 0 0 0 14.3 4.3L20 15m0 5v-5h-5",
  pin: "M9 4h6l-1 6 3 3H7l3-3-1-6Zm3 9v7",
  reply: "M10 8 5 12l5 4M5 12h9a5 5 0 0 1 5 5v1",
  send: "M4 12 20 4l-6 16-3-7-7-1Z",
  sparkle: "M12 3c.6 4.2 2.4 6 6.5 6.5C14.4 10 12.6 11.8 12 16c-.6-4.2-2.4-6-6.5-6.5C9.6 9 11.4 7.2 12 3Zm6 11c.3 2 1.1 2.8 3 3-1.9.3-2.7 1.1-3 3-.3-1.9-1.1-2.7-3-3 1.9-.2 2.7-1 3-3Z",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  gift: "M4 10h16v4H4zM5 14v6h14v-6M12 10v10M12 10c-1.5-3-5-4-5-1.5S10 10 12 10Zm0 0c1.5-3 5-4 5-1.5S14 10 12 10Z",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  check: "m5 12.5 4.5 4.5L19 7.5",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-5v-5m0-3h.01",
  alert: "M12 4 2.5 20h19L12 4Zm0 6v4.5m0 3h.01",
  external: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
  robot: "M7 9h10a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3Zm5-5v5M9.5 14h.01M14.5 14h.01",
  layers: "m12 4 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5",
  pulse: "M3 12h4l2.5-6 5 12 2.5-6h4",
  candles: "M7 4v16M17 4v16M5 8h4v7H5zM15 6h4v9h-4z",
  target: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-4a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0-4a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z",
  coins: "M9 14a6 6 0 1 0 0-12 6 6 0 0 0 0 12Zm6.5-7.8a6 6 0 1 1-6.3 9.6",
  share: "M8 12.5 16 8m-8 3.5L16 16M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm12-6a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm0 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  sidebar: "M4 5h16v14H4zM9 5v14",
  dot: "M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 16,
  label,
  strokeWidth = 1.6,
  ...rest
}: { name: IconName; size?: number; label?: string; strokeWidth?: number } & Omit<SVGProps<SVGSVGElement>, "name">) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      {...rest}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
