/**
 * Icon set — design.md §4 / §5. 24x24 viewBox, stroke-width 1.8, round cap + join, no fill.
 *
 * The five tab icons are ported verbatim from design.md §4 (the paths are given there and are
 * authoritative). The rest are drawn to the same optical weight: same viewBox, same stroke,
 * same cap/join, so nothing in the set looks heavier than its neighbour.
 */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconName =
  | 'home'
  | 'markets'
  | 'bot'
  | 'strategies'
  | 'assets'
  | 'search'
  | 'back'
  | 'gear'
  | 'star'
  | 'starFilled'
  | 'more'
  | 'close'
  | 'chevron'
  | 'plus'
  | 'minus'
  | 'swap'
  | 'check'
  | 'send'
  | 'bell'
  | 'sort'
  | 'grid'
  | 'swapH'
  | 'shield'
  | 'activity'
  | 'chat'
  | 'copy'
  | 'mic'
  | 'waveform'
  | 'sparkle'
  | 'sun'
  | 'moon'
  // Desktop navigation (2026-11-13): the sidebar's destinations and its collapse control.
  | 'target'
  | 'users'
  | 'compass'
  | 'inbox'
  | 'sidebar'
  | 'candles'
  | 'external'
  // Watchlist arranging and trade receipts (2026-11-13).
  | 'chevronUp'
  | 'chevronDown'
  | 'receipt'
  // The phone's money and account rows (2026-11-18): each row its own drawing, none borrowed from another meaning.
  | 'deposit'
  | 'withdraw'
  | 'history'
  | 'pie'
  | 'gift'
  | 'document'
  | 'warning'
  | 'device'
  | 'pulse'
  | 'cards'
  | 'key'
  | 'eye';

export type IconProps = {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
};

/** design.md §4: 21x21 in the tab bar; 1.8 stroke everywhere. */
export function Icon({ name, size = 21, color = 'currentColor', strokeWidth = 1.8 }: IconProps) {
  const common = {
    stroke: color,
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {render(name, common, color)}
    </Svg>
  );
}

/** The shared stroke attributes every glyph carries — design.md §4. */
type Common = {
  stroke: string;
  strokeWidth: number;
  strokeLinecap: 'round';
  strokeLinejoin: 'round';
  fill: string;
};

function render(name: IconName, c: Common, color: string) {
  switch (name) {
    // ── Tab icons, verbatim from design.md §4 ────────────────────────────────
    case 'home':
      return (
        <>
          <Path d="M3 10.5 L12 3.5 L21 10.5 V20 a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z" {...c} />
          <Path d="M9.5 21v-6h5v6" {...c} />
        </>
      );
    case 'markets':
      return (
        <>
          <Path d="M4 4v16h16" {...c} />
          <Path d="M7.5 15.5 L11 11 L14 13.5 L19.5 7" {...c} />
        </>
      );
    case 'bot':
      // design.md §4 "Agents": circle r=8.5, two filled eye dots r=1.15, smile arc.
      return (
        <>
          <Circle cx={12} cy={12} r={8.5} {...c} />
          <Circle cx={9.3} cy={10.4} r={1.15} fill={color} stroke="none" />
          <Circle cx={14.7} cy={10.4} r={1.15} fill={color} stroke="none" />
          <Path d="M9.4 15.2a3.6 3.6 0 0 0 5.2 0" {...c} />
        </>
      );
    case 'strategies':
      // Was design.md's "Trade" slot (two opposed arrows) — PLAN.md §3.5 repurposes the tab,
      // and the two-arrow glyph still reads as "flows running", so it is kept verbatim.
      return (
        <>
          <Path d="M7 4v16" {...c} />
          <Path d="M4 7.5 L7 4 L10 7.5" {...c} />
          <Path d="M17 20V4" {...c} />
          <Path d="M20 16.5 L17 20 L14 16.5" {...c} />
        </>
      );
    case 'assets':
      return (
        <>
          <Rect x={3} y={6.5} width={18} height={13} rx={2.5} {...c} />
          <Path d="M3 10.5h18" {...c} />
          <Path d="M16.5 15h2" {...c} />
        </>
      );

    // ── Supporting glyphs, same optical weight ───────────────────────────────
    case 'search':
      return (
        <>
          <Circle cx={10.5} cy={10.5} r={6.5} {...c} />
          <Path d="M15.5 15.5 L21 21" {...c} />
        </>
      );
    case 'back':
      return <Path d="M15 4.5 L7.5 12 L15 19.5" {...c} />;
    case 'chevron':
      return <Path d="M9.5 4.5 L17 12 L9.5 19.5" {...c} />;
    case 'chevronUp':
      return <Path d="M4.5 15 L12 7.5 L19.5 15" {...c} />;
    case 'chevronDown':
      return <Path d="M4.5 9 L12 16.5 L19.5 9" {...c} />;
    case 'receipt':
      return (
        <>
          <Path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2z" {...c} />
          <Path d="M9 8.5h6M9 12h6M9 15.5h3.5" {...c} />
        </>
      );
    case 'gear':
      return (
        <>
          <Circle cx={12} cy={12} r={3.2} {...c} />
          <Path
            d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2 5.5 5.5"
            {...c}
          />
        </>
      );
    case 'star':
      return <Path d="M12 3.6 L14.6 9.2 L20.6 10 L16.2 14.1 L17.4 20 L12 17.1 L6.6 20 L7.8 14.1 L3.4 10 L9.4 9.2 Z" {...c} />;
    case 'starFilled':
      return (
        <Path
          d="M12 3.6 L14.6 9.2 L20.6 10 L16.2 14.1 L17.4 20 L12 17.1 L6.6 20 L7.8 14.1 L3.4 10 L9.4 9.2 Z"
          fill={color}
          stroke={color}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
      );
    case 'more':
      return (
        <>
          <Circle cx={5.5} cy={12} r={1.35} fill={color} stroke="none" />
          <Circle cx={12} cy={12} r={1.35} fill={color} stroke="none" />
          <Circle cx={18.5} cy={12} r={1.35} fill={color} stroke="none" />
        </>
      );
    case 'close':
      return (
        <>
          <Path d="M6 6 L18 18" {...c} />
          <Path d="M18 6 L6 18" {...c} />
        </>
      );
    case 'plus':
      return (
        <>
          <Path d="M12 5.5v13" {...c} />
          <Path d="M5.5 12h13" {...c} />
        </>
      );
    case 'minus':
      return <Path d="M5.5 12h13" {...c} />;
    case 'swap':
      // screens.md screen 19: the vertical up/down pair inside the 40px seam circle.
      return (
        <>
          <Path d="M8 4.5v15" {...c} />
          <Path d="M4.5 8 L8 4.5 L11.5 8" {...c} />
          <Path d="M16 19.5v-15" {...c} />
          <Path d="M19.5 16 L16 19.5 L12.5 16" {...c} />
        </>
      );
    case 'check':
      return <Path d="M5 12.5 L10 17.5 L19 7" {...c} />;
    case 'mic':
      return (
        <>
          <Rect x={9} y={3.5} width={6} height={11} rx={3} {...c} />
          <Path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" {...c} />
          <Path d="M12 18v2.5" {...c} />
        </>
      );
    case 'waveform':
      return (
        <>
          <Path d="M4.5 10.5v3" {...c} />
          <Path d="M8.25 7.5v9" {...c} />
          <Path d="M12 4.5v15" {...c} />
          <Path d="M15.75 8v8" {...c} />
          <Path d="M19.5 10.5v3" {...c} />
        </>
      );
    case 'sparkle':
      return (
        <>
          <Path d="M11 5c.6 3.4 2.6 5.4 6 6-3.4.6-5.4 2.6-6 6-.6-3.4-2.6-5.4-6-6 3.4-.6 5.4-2.6 6-6Z" {...c} />
          <Path d="M18.5 3v3.5M16.75 4.75h3.5" {...c} />
        </>
      );
    case 'sun':
      return (
        <>
          <Circle cx={12} cy={12} r={4} {...c} />
          <Path d="M12 2.75v2M12 19.25v2M2.75 12h2M19.25 12h2M5.46 5.46l1.41 1.41M17.13 17.13l1.41 1.41M5.46 18.54l1.41-1.41M17.13 6.87l1.41-1.41" {...c} />
        </>
      );
    case 'moon':
      return <Path d="M19.5 14.2A7.5 7.5 0 0 1 9.8 4.5a7.75 7.75 0 1 0 9.7 9.7Z" {...c} />;
    case 'send':
      return (
        <>
          <Path d="M12 19.5v-15" {...c} />
          <Path d="M6 10.5 L12 4.5 L18 10.5" {...c} />
        </>
      );
    case 'bell':
      return (
        <>
          <Path d="M6.5 10a5.5 5.5 0 0 1 11 0c0 4 1.5 5.5 1.5 5.5H5S6.5 14 6.5 10Z" {...c} />
          <Path d="M10.2 18.5a2 2 0 0 0 3.6 0" {...c} />
        </>
      );
    case 'sort':
      return (
        <>
          <Path d="M4.5 7h15" {...c} />
          <Path d="M7 12h10" {...c} />
          <Path d="M10 17h4" {...c} />
        </>
      );

    // ── The simple shell (2026-09-12) ────────────────────────────────────────
    case 'grid':
      return (
        <>
          <Rect x={3.5} y={3.5} width={7} height={7} rx={2} {...c} />
          <Rect x={13.5} y={3.5} width={7} height={7} rx={2} {...c} />
          <Rect x={3.5} y={13.5} width={7} height={7} rx={2} {...c} />
          <Rect x={13.5} y={13.5} width={7} height={7} rx={2} {...c} />
        </>
      );
    case 'swapH':
      // ⇄ — two opposed horizontal arrows, the way wallets draw "swap".
      return (
        <>
          <Path d="M4.5 8.5h14" {...c} />
          <Path d="M15 5 L18.5 8.5 L15 12" {...c} />
          <Path d="M19.5 15.5h-14" {...c} />
          <Path d="M9 12 L5.5 15.5 L9 19" {...c} />
        </>
      );
    case 'shield':
      return <Path d="M12 3.5 L19 6.3 V11.5 C19 16.1 16 19.5 12 21 C8 19.5 5 16.1 5 11.5 V6.3 Z" {...c} />;
    case 'target':
      // Predict: an outcome to call.
      return (
        <>
          <Circle cx={12} cy={12} r={8.5} {...c} />
          <Circle cx={12} cy={12} r={4.5} {...c} />
          <Circle cx={12} cy={12} r={1.2} fill={color} stroke="none" />
        </>
      );
    case 'users':
      // Crews: two people.
      return (
        <>
          <Circle cx={9} cy={8.5} r={3.5} {...c} />
          <Path d="M2.8 19.5c.6-3.2 3.1-5 6.2-5s5.6 1.8 6.2 5" {...c} />
          <Path d="M15.5 5.3a3.4 3.4 0 0 1 0 6.4" {...c} />
          <Path d="M17.8 14.8c1.9.6 3.1 2.2 3.4 4.7" {...c} />
        </>
      );
    case 'compass':
      return (
        <>
          <Circle cx={12} cy={12} r={8.5} {...c} />
          <Path d="M15.5 8.5 L13.3 13.3 L8.5 15.5 L10.7 10.7 Z" {...c} />
        </>
      );
    case 'inbox':
      return (
        <>
          <Path d="M4 13.5 L6.2 5.6a1.5 1.5 0 0 1 1.4-1.1h8.8a1.5 1.5 0 0 1 1.4 1.1L20 13.5V18a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18Z" {...c} />
          <Path d="M4 13.5h4.5l1 2h5l1-2H20" {...c} />
        </>
      );
    case 'sidebar':
      return (
        <>
          <Rect x={3.5} y={4.5} width={17} height={15} rx={2.5} {...c} />
          <Path d="M9.5 4.5v15" {...c} />
        </>
      );
    case 'candles':
      return (
        <>
          <Path d="M7 3.5v17M17 3.5v17" {...c} />
          <Rect x={4.8} y={7} width={4.4} height={8} rx={1} {...c} />
          <Rect x={14.8} y={10} width={4.4} height={6} rx={1} {...c} />
        </>
      );
    case 'external':
      return (
        <>
          <Path d="M13.5 4.5h6v6" {...c} />
          <Path d="M19.5 4.5 L11 13" {...c} />
          <Path d="M17.5 14v4a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V8A1.5 1.5 0 0 1 6 6.5h4" {...c} />
        </>
      );
    case 'activity':
      return <Path d="M3 12h4 l2.5-6 l5 12 l2.5-6 H21" {...c} />;
    case 'chat':
      // The speech bubble with the agent's face — the same bot the roster and proposal cards draw.
      return (
        <>
          <Path
            d="M21 11.5c0 4.14-4.03 7.5-9 7.5a10.5 10.5 0 0 1-2.6-.32L4.5 20.5l1.2-3.2A7.02 7.02 0 0 1 3 11.5C3 7.36 7.03 4 12 4s9 3.36 9 7.5Z"
            {...c}
          />
          <Circle cx={9.2} cy={11.2} r={1.15} fill={color} stroke="none" />
          <Circle cx={14.8} cy={11.2} r={1.15} fill={color} stroke="none" />
          <Path d="M9.3 14.2a3.4 3.4 0 0 0 5.4 0" {...c} />
        </>
      );
    case 'copy':
      // Two sheets, the front one whole — the way every wallet draws "copy".
      return (
        <>
          <Rect x={8.5} y={8.5} width={12} height={12} rx={2.5} {...c} />
          <Path d="M15.5 8.5V5.5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3" {...c} />
        </>
      );
    case 'deposit':
      // An arrow landing in a tray.
      return (
        <>
          <Path d="M12 3.5v10.5" {...c} />
          <Path d="M7.8 10 L12 14.2 L16.2 10" {...c} />
          <Path d="M4.5 14.5v3a2.5 2.5 0 0 0 2.5 2.5h10a2.5 2.5 0 0 0 2.5-2.5v-3" {...c} />
        </>
      );
    case 'withdraw':
      // The same tray, the arrow leaving it.
      return (
        <>
          <Path d="M12 14V3.5" {...c} />
          <Path d="M7.8 7.7 L12 3.5 L16.2 7.7" {...c} />
          <Path d="M4.5 14.5v3a2.5 2.5 0 0 0 2.5 2.5h10a2.5 2.5 0 0 0 2.5-2.5v-3" {...c} />
        </>
      );
    case 'history':
      // A clock whose rim turns back on itself.
      return (
        <>
          <Path d="M4.2 12a7.8 7.8 0 1 0 2.3-5.5" {...c} />
          <Path d="M4 3.8v3.4h3.4" {...c} />
          <Path d="M12 8v4.3l2.8 1.8" {...c} />
        </>
      );
    case 'pie':
      // Allocation: a ring with one slice lifted out.
      return (
        <>
          <Path d="M10.5 4.6A7.9 7.9 0 1 0 19.4 13.5H10.5Z" {...c} />
          <Path d="M13.5 3.5a7 7 0 0 1 7 7h-7Z" {...c} />
        </>
      );
    case 'gift':
      // Invite: a box tied once, the bow on top.
      return (
        <>
          <Rect x={4} y={9} width={16} height={11} rx={2} {...c} />
          <Path d="M3.5 9h17" {...c} />
          <Path d="M12 9v11" {...c} />
          <Path d="M12 9C10.5 5.5 6.5 5 6.5 7.3S10 9 12 9Z" {...c} />
          <Path d="M12 9c1.5-3.5 5.5-4 5.5-1.7S14 9 12 9Z" {...c} />
        </>
      );
    case 'document':
      return (
        <>
          <Path d="M14 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8Z" {...c} />
          <Path d="M14 3.5V8h4.5" {...c} />
          <Path d="M8.8 12.5h6.4M8.8 16h4.4" {...c} />
        </>
      );
    case 'warning':
      return (
        <>
          <Path d="M10.3 4.6a2 2 0 0 1 3.4 0l7 12.2A2 2 0 0 1 19 19.8H5a2 2 0 0 1-1.7-3Z" {...c} />
          <Path d="M12 9.5v4" {...c} />
          <Circle cx={12} cy={16.6} r={1.05} fill={color} stroke="none" />
        </>
      );
    case 'device':
      // xorrpad: a keypad with a screen above its keys.
      return (
        <>
          <Rect x={4} y={3.5} width={16} height={17} rx={3} {...c} />
          <Rect x={7} y={6.5} width={10} height={4.5} rx={1.2} {...c} />
          <Circle cx={8.6} cy={14.6} r={1} fill={color} stroke="none" />
          <Circle cx={12} cy={14.6} r={1} fill={color} stroke="none" />
          <Circle cx={15.4} cy={14.6} r={1} fill={color} stroke="none" />
          <Circle cx={8.6} cy={17.6} r={1} fill={color} stroke="none" />
          <Circle cx={12} cy={17.6} r={1} fill={color} stroke="none" />
          <Circle cx={15.4} cy={17.6} r={1} fill={color} stroke="none" />
        </>
      );
    case 'pulse':
      // Status: a heartbeat inside a rounded frame.
      return (
        <>
          <Rect x={3.5} y={4.5} width={17} height={15} rx={3.5} {...c} />
          <Path d="M6.5 12.5h2.6l1.6-3.4 2.4 6 1.6-2.6h2.8" {...c} />
        </>
      );
    case 'cards':
      // The Discover deck: two cards fanned.
      return (
        <>
          <Rect x={9} y={4} width={10.5} height={15} rx={2.4} transform="rotate(10 14.25 11.5)" {...c} />
          <Rect x={4.5} y={5} width={10.5} height={15} rx={2.4} transform="rotate(-8 9.75 12.5)" {...c} />
        </>
      );
    case 'key':
      return (
        <>
          <Circle cx={8} cy={15.5} r={4} {...c} />
          <Path d="M10.9 12.6 L19.5 4" {...c} />
          <Path d="M16.5 7 L19 9.5" {...c} />
          <Path d="M14.2 9.3 L16.2 11.3" {...c} />
        </>
      );
    case 'eye':
      return (
        <>
          <Path d="M2.8 12C4.8 7.8 8.1 5.8 12 5.8s7.2 2 9.2 6.2c-2 4.2-5.3 6.2-9.2 6.2S4.8 16.2 2.8 12Z" {...c} />
          <Circle cx={12} cy={12} r={2.8} {...c} />
        </>
      );
  }
}
