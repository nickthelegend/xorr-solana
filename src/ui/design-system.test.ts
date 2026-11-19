/**
 * The brief's rules, turned into failing tests.
 *
 * Everything here is a constraint from `design.md`, `animations.md` or the handoff brief
 * that a future edit could quietly break — the type scale drifting off the em conversions,
 * a `fontWeight` sneaking back in, green appearing as a selection colour, an `elevation`
 * on a card, a chart hardcoding a pixel.
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { FONTS } from './fonts';
import { allocationPalette, allocationUnknown, colors, duration, radius, size, space } from './tokens';
import {
  MIN_FONT_SIZE,
  MIN_GREY_FONT_SIZE,
  numericRoles,
  numericVariants,
  roleOf,
  roles,
  textInk,
  type as typeScale,
  variantColor,
  type Role,
  type TypeVariant,
} from './type';
import { MINUS, money, percent, price, quantity, wholeMoney } from './format';
import {
  axisLabels,
  axisPrices,
  candleGeometry,
  tightProjection,
  toPct,
  wideProjection,
  type Candle,
} from './charts/projection';
import { columns } from './charts/useMeasuredBox';

const UI = __dirname;
const VARIANTS = Object.keys(typeScale) as TypeVariant[];

function sources(): { rel: string; src: string }[] {
  const out: { rel: string; src: string }[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e.name) && !e.name.endsWith('.test.ts')) {
        out.push({ rel: path.relative(UI, p), src: fs.readFileSync(p, 'utf8') });
      }
    }
  };
  walk(UI);
  return out;
}

/** design.md values are quoted throughout the docblocks; only real code counts. */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, '');
}

describe('type scale — design.md §2', () => {
  it('every variant names BOTH a bundled family and its weight', () => {
    // Neither alone is enough for the three platforms this ships to. Android does not
    // synthesise a weight for a custom family, so the family must encode it; web matches on
    // family AND weight through react-native-web's CSS, so dropping the weight leaves the
    // browser to choose one. See the docblock in `type.ts`.
    const families = Object.values(FONTS) as string[];
    for (const name of VARIANTS) {
      const v = typeScale[name];
      expect(families, `${name} uses an unbundled family`).toContain(v.fontFamily);
      expect(v.fontWeight, `${name} has no fontWeight — web will guess one`).toBeDefined();
      // And the two must agree, or the platforms disagree with each other.
      expect(FONTS[String(v.fontWeight) as keyof typeof FONTS], `${name} family/weight mismatch`)
        .toBe(v.fontFamily);
    }
  });

  it('every variant carries absolute lineHeight and letterSpacing, and kills font padding', () => {
    for (const name of VARIANTS) {
      const v = typeScale[name];
      expect(typeof v.lineHeight, `${name} lineHeight`).toBe('number');
      expect(typeof v.letterSpacing, `${name} letterSpacing`).toBe('number');
      expect(v.includeFontPadding, `${name} includeFontPadding`).toBe(false);
    }
  });

  /*
   * 2026-11-18, LAYOUT-STUDY.md's recommended scale: 38 roles on 24 sizes (seven of them half-points, floor 9.5)
   * became 14 roles on whole sizes. The old names survive as aliases, so the count that matters is distinct metrics.
   */
  it('is fourteen roles on whole sizes, and every old name is one of them', () => {
    expect(Object.keys(roles)).toHaveLength(14);
    const metrics = new Set(VARIANTS.map((name) => typeScale[name]));
    expect(metrics.size, 'an alias carries metrics of its own').toBe(14);
    for (const name of VARIANTS) {
      expect(Number.isInteger(typeScale[name].fontSize), `${name} is on a half point`).toBe(true);
      expect(typeScale[name]).toBe(roles[roleOf(name)]);
    }
  });

  it('nothing is below 11pt', () => {
    expect(MIN_FONT_SIZE).toBe(11);
    for (const name of VARIANTS) {
      expect(typeScale[name].fontSize, `${name}`).toBeGreaterThanOrEqual(11);
    }
  });

  it('the roles are the study\u2019s table', () => {
    const table: Record<Role, [number, number, string, number]> = {
      displayL: [40, 48, '600', -0.8],
      displayM: [34, 40, '600', -0.7],
      amount: [48, 56, '600', -1],
      // Clashy v14's scale (mono-proto, 2026-11-18): title 24, section heads 17, row titles and values 15.
      title: [24, 30, '700', -0.4],
      tab: [18, 24, '700', -0.2],
      section: [17, 22, '600', -0.2],
      rowTitle: [15, 20, '600', 0],
      rowValue: [15, 20, '600', 0],
      body: [15, 22, '400', 0],
      meta: [13, 18, '400', 0],
      pill: [13, 16, '600', 0],
      button: [16, 20, '600', 0],
      label: [12, 16, '500', 0],
      micro: [11, 14, '600', 0.4],
    };
    for (const [role, [fontSize, lineHeight, fontWeight, letterSpacing]] of Object.entries(table)) {
      expect(roles[role as Role], role).toMatchObject({ fontSize, lineHeight, fontWeight, letterSpacing });
    }
    // Hero figures at 600, not 700, and none over 40 except the keypad entry.
    for (const role of ['displayL', 'displayM', 'amount'] as const) expect(roles[role].fontWeight).toBe('600');
  });

  it('tabular figures on the figure roles only', () => {
    for (const role of Object.keys(roles) as Role[]) {
      const tabular = (roles[role].fontVariant ?? []).includes('tabular-nums');
      expect(tabular, role).toBe((numericRoles as readonly Role[]).includes(role));
    }
  });

  it('no caps eyebrow is left: only a badge is uppercase', () => {
    for (const role of Object.keys(roles) as Role[]) {
      expect(roles[role].textTransform === 'uppercase', role).toBe(role === 'micro');
    }
  });

  it('two text inks: every grey folds onto ink55, and no grey is drawn under 12pt', () => {
    for (const grey of [colors.ink70, colors.ink65, colors.ink50, colors.ink45, colors.ink40, colors.ink30, colors.ink28]) {
      expect(textInk('meta', grey)).toBe(colors.ink55);
    }
    // The disabled control's ink is the one grey left alone.
    expect(textInk('button', colors.ink35)).toBe(colors.ink35);
    expect(textInk('rowTitle', colors.accent)).toBe(colors.accent);
    for (const name of VARIANTS) {
      if (typeScale[name].fontSize < MIN_GREY_FONT_SIZE) {
        expect(textInk(name, variantColor[name]), name).not.toBe(colors.ink55);
        expect(textInk(name, colors.ink45), name).not.toBe(colors.ink55);
      }
    }
  });

  it('the numeric roles are all real variants', () => {
    for (const name of numericVariants) expect(VARIANTS).toContain(name);
  });
});

describe('motion — animations.md', () => {
  /*
   * 150/180/250 is the INTERACTION scale and is still closed. Three durations sit off it, each with
   * its reason in tokens.ts: `pulse`, the ambient skeleton loop; and — since 2026-09-12 — `enter` and
   * `draw`, a screen ARRIVING rather than a control responding. Anything else new still has to argue
   * its way in here first.
   */
  it('interaction is 150 / 180 / 250; arrival is enter and draw; the skeleton pulses; an orb breathes', () => {
    const { pulse, enter, draw, breathe, ...interaction } = duration;
    expect(Object.values(interaction).sort((a, b) => a - b)).toEqual([150, 180, 250]);
    expect(enter).toBe(280);
    expect(draw).toBe(450);
    expect(pulse).toBe(900);
    // animations.md sanctions "a slow 3–4s scale breathe" on a working agent's orb, and nothing faster.
    expect(breathe).toBeGreaterThanOrEqual(3000);
    expect(breathe).toBeLessThanOrEqual(4000);
  });

  // The whole animated inventory:
  //   HoldButton      the stop's fill while it is held    600ms  (linear: the hold's clock, 2026-09-14)
  //   Switch          knob transform + track background   180ms
  //   Segmented       thumb background                    150ms
  //   Progress        track width                         250ms  ("reads as progress")
  //   States          skeleton block opacity, looping     900ms  (the only loop in the app)
  //   Rise            a section fading up into place      280ms  (arrival, 2026-09-12; 420 → 280 on 2026-11-12)
  //   RollingNumber   digits rising into their slots      420ms  (arrival, 28ms apart — never counting)
  //                  a changed character handed over     180ms  (`roll`, own money only — still never counting)
  //   AreaChart       the line revealed left to right     700ms  (arrival)
  //   Candlestick     the candles revealed left to right  700ms  (arrival)
  //   TabBar          the whole bar down and back up      250ms  (making way for the Messages drawer, 2026-09-16)
  //   TradingTicker   the dot, while a run is in flight     900ms  (the skeleton's cadence; stops when the run does)
  //   FillReceipt     a confirmed fill's receipt arriving   420ms  (arrival; once, on the signature — never on mount)
  //   CloseResult     what a close realised, scaling in     250ms  (the one fill-confirmation scale-in; silent when unmeasured)
  //   AllocationDonut the ring sweeping clockwise on load    700ms  (arrival, the chart reveal beat — revealed, never resized)
  //   ValueTimeline   the recorded history revealed L→R     700ms  (arrival; no point ever moves to a new value)
  //   AgentOrb        the agent's stage: breathe / settle  3600ms (thinking) · 900ms (executing) · 250ms (decided, filled)
  //   StopCurtain     the kill switch's own screen         420ms  (the curtain down) · 250ms (the confirm badge)
  //   LeverageDial    the knob turning onto its step        150ms  (interaction; the ring follows the finger)
  //   PullToFind      the search pill following a pull     —      (no timing: every frame is the finger's position)
  //   TourPager       the tour's art and dots following the page  —  (no timing: read from the scroll position)
  //   SwipeDeck       a thrown card leaving / settling     250ms  (arrival, the card leaving) · 180ms (settling back)
  //   ListRise        a list's rows rising into place       280ms  (arrival, 35ms apart, capped at row 10; none past 20 — 2026-11-19)
  //   PopIn           a medal / crest / badge settling      180ms fade + to 1.06 · 250ms back to 1 (once, on mount — 2026-11-19)
  //   MessageIn       a message that arrived in an open room 180ms (arrival, up 8pt + fade; never the history — 2026-11-19)
  //   TabFade         a new tab's content fading in         180ms  (interaction; never the first tab — 2026-11-19)
  //   Float           hero art drifting up 4pt and back    3600ms each way (the third loop; art only — 2026-11-19)
  // A new entry here means a primitive started animating something the policy does not sanction.
  // Argue it into motion.ts first, or take the animation out.
  it('only the sanctioned primitives animate', () => {
    const animated = sources()
      .filter(({ src }) => /from 'react-native-reanimated'/.test(src))
      .map(({ rel }) => rel)
      .sort();
    expect(animated).toEqual([
      'AgentOrb.tsx',
      'CloseResult.tsx',
      'FillReceipt.tsx',
      // Hero art on an empty state or onboarding card, drifting 4pt over `duration.breathe`.
      'Float.tsx',
      'HoldButton.tsx',
      // The leverage knob: follows the finger round on the UI thread, settles onto its step at `duration.fast`.
      'LeverageDial.tsx',
      // A list's rows arriving on the row beat, capped; and a message arriving in an open room.
      'ListRise.tsx',
      'MessageIn.tsx',
      // A mark the person earned or chose, settling once.
      'PopIn.tsx',
      'Progress.tsx',
      // Home's pull-down search: the pill follows the overscroll in the scroll handler, frame by frame, with no timing.
      'PullToFind.tsx',
      'Rise.tsx',
      'RollingNumber.tsx',
      'Segmented.tsx',
      // The bottom sheet: rises on the arrival curve, follows a drag, falls on the interaction curve.
      'Sheet.tsx',
      'States.tsx',
      'StopCurtain.tsx',
      // The Discover deck: the top card follows the finger, leaves on the arrival curve, settles on the interaction one.
      'SwipeDeck.tsx',
      'Switch.tsx',
      'TabBar.tsx',
      // A tab's new content fading in under TextTabs / ChipTabs.
      'TabFade.tsx',
      // The pop-up: drops in on the arrival curve, leaves on the interaction curve.
      'Toast.tsx',
      // The first-run tour: art and dots follow the page's scroll position frame by frame, with no timing.
      'TourPager.tsx',
      'TradingTicker.tsx',
      'charts/AllocationDonut.tsx',
      'charts/AreaChart.tsx',
      'charts/Candlestick.tsx',
      'charts/ValueTimeline.tsx',
      'motion.ts',
    ]);
  });

  /*
   * The loop is allowed in exactly one file. `withRepeat` anywhere else is how an app acquires a
   * pulsing dot, a breathing button and a spinning badge one reasonable-seeming commit at a time.
   */
  it('only the skeleton and a working agent\u2019s orb loop', () => {
    /*
     * Two, and both are argued for in animations.md: the skeleton block, which is not content and says
     * "still coming"; and an orb whose agent is thinking or acting, which animations.md's own "If you add
     * motion" asks for by name. Both stop the moment the state that justifies them ends.
     */
    const looping = sources()
      .filter(({ src }) => /withRepeat/.test(stripComments(src)))
      .map(({ rel }) => rel)
      .sort();
    expect(looping).toEqual(['AgentOrb.tsx', 'Float.tsx', 'States.tsx', 'TradingTicker.tsx']);
  });

  /*
   * The 2026-11-19 primitives, held to the numbers animations.md argues for them. "A lot of motion" is safe only while
   * each primitive stays this small; a later edit that makes the float bigger or the pop bouncier fails here first.
   */
  describe('the 2026-11-19 primitives keep their own limits', () => {
    const read = (f: string) => stripComments(fs.readFileSync(path.join(UI, f), 'utf8'));
    /* motion.ts imports reanimated, which does not load on Node, so its constants are read from the source. */
    const motionSrc = read('motion.ts');
    const constant = (name: string): number => {
      const m = motionSrc.match(new RegExp(`export const ${name} = ([\\d.]+);`));
      if (!m) throw new Error(`motion.ts has no ${name}`);
      return Number(m[1]);
    };

    it('the float is art-sized: at most 4pt, at the breathing pace, taking no touches', () => {
      expect(constant('FLOAT_TRAVEL')).toBeLessThanOrEqual(4);
      const src = read('Float.tsx');
      expect(src).toMatch(/timing\(duration\.breathe, reduced\)/);
      expect(src).toMatch(/pointerEvents="none"/);
      expect(src).toMatch(/cancelAnimation\(lift\)/);
    });

    it('the pop goes 6% past its size and no further, once, in two eased timings', () => {
      expect(constant('POP_PEAK')).toBeGreaterThan(1);
      expect(constant('POP_PEAK')).toBeLessThanOrEqual(1.06);
      const src = read('PopIn.tsx');
      expect(src).not.toMatch(/withRepeat|setTimeout|setInterval/);
      expect(src.match(/withTiming\(/g)).toHaveLength(3);
    });

    it('rows arrive on a capped beat, so the longest list is in place in under 0.7s', () => {
      expect(constant('ROW_STAGGER')).toBeLessThan(constant('STAGGER'));
      expect(constant('ROW_CAP') * constant('ROW_STAGGER') + duration.enter).toBeLessThan(700);
      expect(constant('ROW_ANIMATED')).toBeGreaterThanOrEqual(constant('ROW_CAP'));
      expect(constant('ROW_RISE')).toBeLessThan(25);
    });

    it('a room animates the messages that arrived, never the history it opened with', () => {
      const src = read('MessageIn.tsx');
      expect(src).toMatch(/if \(ready && history === null\) setHistory\(new Set\(ids\)\)/);
      expect(src).not.toMatch(/Date\.now|setTimeout|setInterval/);
    });

    it('the first tab does not fade — only a change of tab does', () => {
      const src = read('TabFade.tsx');
      expect(src).toMatch(/const \[first\] = useState\(tab\)/);
      expect(src).toMatch(/const fades = changed \|\| tab !== first/);
    });
  });

  /*
   * The orb performs a stage it is GIVEN. A stage it advanced itself — on a timer, a delay or an interval
   * — would be an animation asserting that an agent is thinking when nothing has been asked of it.
   */
  it('the orb\u2019s stage comes from its prop, never from a clock', () => {
    const src = stripComments(fs.readFileSync(path.join(UI, 'AgentOrb.tsx'), 'utf8'));
    expect(/setTimeout|setInterval|withDelay|withSequence|Date\.now/.test(src)).toBe(false);
    expect(src).toMatch(/useStageMotion\(stage\)/);
  });

  /*
   * The skeleton may pulse; a figure may never. `Placeholder` renders an `Animated.View` and stands
   * in for a value that is ABSENT — the moment a real one exists the block is gone, so the price
   * rule is untouched. This pins that it never becomes a text node.
   */
  it('the skeleton animates a block, never a value', () => {
    const src = stripComments(fs.readFileSync(path.join(UI, 'States.tsx'), 'utf8'));
    expect(/Animated\.Text/.test(src)).toBe(false);
    expect(/Animated\.View/.test(src)).toBe(true);
  });

  it('no spring, no bounce, no custom bezier', () => {
    for (const { rel, src } of sources()) {
      expect(/withSpring|Easing\.bounce|Easing\.elastic|Easing\.bezier/.test(stripComments(src)), rel).toBe(
        false,
      );
    }
  });
});

describe('the one product rule — green and red are P&L only', () => {
  const PNL = ['colors.up', 'colors.down', 'colors.candleUp', 'colors.candleDown'];

  it('the selection primitives never reach for a P&L colour', () => {
    for (const file of ['Pill.tsx', 'Segmented.tsx', 'TabBar.tsx']) {
      const src = stripComments(fs.readFileSync(path.join(UI, file), 'utf8'));
      for (const token of PNL) {
        // TabBar's one green is the kill-switch status dot, which reports whether agents
        // are trading — not which tab is open.
        const allowed = file === 'TabBar.tsx' && token === 'colors.up';
        if (allowed) continue;
        expect(src.includes(token), `${file} uses ${token}`).toBe(false);
      }
    }
  });

  it('selection is white-on-dark', () => {
    const pill = stripComments(fs.readFileSync(path.join(UI, 'Pill.tsx'), 'utf8'));
    expect(pill).toMatch(/selected\s*\?[\s\S]*colors\.ink/);
  });
});

describe('the purple theme — 2026-11-18', () => {
  // The founder's rule: black, purple and white. Green is gains (and red losses) in figures and candles, and the one
  // green that is not a gain is the dot beside the XORR wordmark, which is art (`assets/brand/xorr-wordmark.png`).
  // `brandMint` exists for that dot alone, so no screen or primitive may reach for it.
  it('no code draws the brand mint', () => {
    const root = path.resolve(UI, '..', '..');
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) {
          if (e.name !== 'node_modules' && e.name !== 'web') walk(p);
        } else if (/\.tsx?$/.test(e.name) && !e.name.endsWith('.test.ts') && e.name !== 'tokens.ts') {
          if (/colors\.brandMint|chat\.brandGreen/.test(stripComments(fs.readFileSync(p, 'utf8')))) {
            offenders.push(path.relative(root, p));
          }
        }
      }
    };
    walk(path.join(root, 'src'));
    walk(path.join(root, 'app'));
    expect(offenders).toEqual([]);
  });

  it('the accent fill carries deep ink, never white', () => {
    expect(colors.accentInk).not.toBe(colors.ink);
  });
});

describe('platform rules', () => {
  it('no card carries an elevation — the 1px cardBorder is the whole separation', () => {
    for (const { rel, src } of sources()) {
      expect(/\belevation\b/.test(stripComments(src)), rel).toBe(false);
    }
  });

  it('no primitive declares a hover state', () => {
    for (const { rel, src } of sources()) {
      expect(/onHover|hovered|:hover/.test(stripComments(src)), rel).toBe(false);
    }
  });

  it('every Pressable goes through Press, which kills the Android ripple', () => {
    for (const { rel, src } of sources()) {
      if (rel === 'Press.tsx') continue;
      expect(/<Pressable\b/.test(stripComments(src)), `${rel} uses Pressable directly`).toBe(false);
    }
  });

  it('the touch-target floor is 44', () => {
    expect(size.hit).toBe(44);
    expect(size.stepperCircle).toBeLessThan(size.hit);
    expect(size.switchH).toBeLessThan(size.hit);
    expect(size.pillH).toBeLessThan(size.hit);
  });
});

describe('tokens', () => {
  it('the spacing scale is design.md §3 exactly', () => {
    // 24 joined on 2026-11-18 as the section gap, and the gutter went from 20 to the leaders' 16 (LAYOUT-BLUEPRINT G1).
    const scale = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 30, 34, 38, 44];
    for (const n of scale) expect(space[`s${n}` as keyof typeof space]).toBe(n);
    expect(space.gutter).toBe(16);
    expect(space.sheetGutter).toBe(16);
  });

  it('no colour is written as a bare hex outside tokens.ts', () => {
    // The rule that keeps the token table meaningful: if a primitive can type `#141516`,
    // the table stops being the single place a colour is decided, and the next change to
    // `surfaceAlt` misses whichever component spelled it out.
    const offenders: string[] = [];
    for (const { rel, src } of sources()) {
      if (rel === 'tokens.ts') continue;
      const code = stripComments(src);
      for (const m of code.matchAll(/#[0-9A-Fa-f]{3,8}\b/g)) {
        // SVG gradient/filter ids are `#id` references, not colours.
        if (/url\(#/.test(code.slice(Math.max(0, m.index! - 5), m.index! + 1))) continue;
        offenders.push(`${rel}: ${m[0]}`);
      }
    }
    expect(offenders, `bare hex outside tokens.ts:\n${offenders.join('\n')}`).toEqual([]);
  });

  it('the §1 colours are verbatim', () => {
    // 2026-11-18 evening, PROTOTYPE (mono-proto): Clashy v14's dark palette inside Sanctum's simple structure, the
    // founder's pick. Pure black, one card surface, one lavender accent with dark ink on it, green and red for numbers.
    expect(colors.bg).toBe('#000000');
    expect(colors.surface).toBe(colors.bg);
    expect(colors.surfaceAlt).toBe('#0F0F12');
    expect(colors.control).toBe('#1E1C25');
    expect(colors.accent).toBe('#AB9FF2');
    expect(colors.accentInk).toBe('#160F33');
    expect(colors.chip).toBe('#1E1C25');
    expect(colors.up).toBe('#30D158');
    expect(colors.down).toBe('#FF453A');
    expect(colors.warn).toBe('#E8C64A');
    expect(colors.candleUp).toBe('#30D158');
    expect(colors.candleDown).toBe('#FF453A');
    expect(colors.hairline).toBe('#1E1E22');
    expect(colors.hairlineStrong).toBe('#232328');
    expect(colors.cardBorder).toBe('transparent');
    expect(colors.sheet.bg).toBe('#FFFFFF');
    expect(colors.sheet.fill).toBe('#F2F2F5');
    expect(colors.sheet.tick).toBe('#E4E4E9');
  });

  it('every agent gradient is a c1/c2 pair', () => {
    for (const [name, g] of Object.entries(colors.agent) as [string, { c1: string; c2: string }][]) {
      expect(g.c1, name).toMatch(/^#[0-9A-F]{6}$/i);
      expect(g.c2, name).toMatch(/^#[0-9A-F]{6}$/i);
    }
  });

  it('radius covers every §3 band', () => {
    expect(radius.full).toBeGreaterThan(1000);
    expect([radius.panel, radius.panelXl]).toEqual([22, 26]);
    expect([radius.sheet, radius.sheetLg]).toEqual([30, 34]);
  });
});

describe('candle projection — design.md §6', () => {
  const series: Candle[] = [
    { open: 66120, high: 66480, low: 66020, close: 66400 },
    { open: 66400, high: 66520, low: 66180, close: 66240 },
    { open: 66300, high: 66620, low: 66240, close: 66560 },
  ];

  it('tight pads by a fifth of the range, capped at 120 — the prototype series still gets ±120', () => {
    // Range 600, a fifth is 120: the $66k prototype draws exactly as design.md §6 wrote it.
    expect(tightProjection(series)).toEqual({ hi: 66620 + 120, lo: 66020 - 120 });
  });

  it('a cheap asset fills the box instead of flattening into a line', () => {
    // AAVE at ~$126 with a two-dollar day. A fixed ±120 made the range 1% of the box.
    const cheap: Candle[] = [
      { open: 125.1, high: 126.4, low: 124.9, close: 126.0 },
      { open: 126.0, high: 126.9, low: 125.6, close: 126.2 },
    ];
    const p = tightProjection(cheap);
    const range = 126.9 - 124.9;
    expect(p.hi - p.lo).toBeCloseTo(range * 1.4, 6);
    expect((range / (p.hi - p.lo)) * 100).toBeGreaterThan(70);
  });

  it('wide brackets the TP and SL prices at ±150, at any setting', () => {
    // TP inside the series range: the series still sets the bound.
    expect(wideProjection(series, 66500, 66100)).toEqual({ hi: 66620 + 150, lo: 66020 - 150 });
    // TP outside it: the bound follows the marker, so it stays in frame.
    expect(wideProjection(series, 68000, 64000)).toEqual({ hi: 68000 + 150, lo: 64000 - 150 });
  });

  it('price maps to a percentage from the top', () => {
    const p = { hi: 100, lo: 0 };
    expect(toPct(p, 100)).toBe(0);
    expect(toPct(p, 0)).toBe(100);
    expect(toPct(p, 75)).toBe(25);
  });

  it('a doji still draws — the body floor is 1.4% of the box', () => {
    const p = tightProjection(series);
    const flat = candleGeometry(p, { open: 66300, high: 66400, low: 66200, close: 66300 });
    expect(flat.bodyHeightPct).toBe(1.4);
    expect(flat.up).toBe(true);
  });

  it('a down candle draws its body from open to close', () => {
    const p = { hi: 100, lo: 0 };
    const down = candleGeometry(p, { open: 80, high: 90, low: 50, close: 60 });
    expect(down.up).toBe(false);
    expect(down.bodyTopPct).toBe(20); // open, the higher of the two
    expect(down.bodyHeightPct).toBe(20); // down to the close
    expect(down.wickTopPct).toBe(10);
    expect(down.wickHeightPct).toBe(40);
  });

  it('axis prices derive from the active projection', () => {
    expect(axisPrices({ hi: 100, lo: 0 })).toEqual([100, 75, 50, 25, 0]);
  });

  it('charts hold no pixel positions of their own', () => {
    for (const { rel, src } of sources()) {
      if (!rel.startsWith('charts')) continue;
      const code = stripComments(src);
      // Coordinates are computed from the projection and the measured box. A literal 0
      // is an origin, not a placed pixel — anything else is a hand-placed coordinate.
      expect(
        /\b(?:x|y|x1|y1|x2|y2|cx|cy)=\{(?:[1-9][0-9]*|0\.[0-9]+)(?:\.[0-9]+)?\}/.test(code),
        rel,
      ).toBe(false);
    }
  });
});

describe('formatting — state.md', () => {
  it('negatives use U+2212, not a hyphen', () => {
    expect(MINUS).toBe('−');
    expect(money(-4.22, { signed: true })).toBe('−$4.22');
    expect(percent(-5.4)).toBe('−5.4%');
    expect(money(-4.22).includes('-')).toBe(false);
  });

  it('anything over 999 keeps its separators', () => {
    expect(money(4862.18)).toBe('$4,862.18');
    expect(wholeMoney(66560)).toBe('$66,560');
    expect(quantity(1750.3)).toBe('1,750.3000');
  });

  it('a price takes the decimals its magnitude calls for', () => {
    expect(price(66560)).toBe('$66,560');
    expect(price(88.32)).toBe('$88.32');
    expect(price(0.1842)).toBe('$0.1842');
  });

  it('percentages are always signed to one decimal', () => {
    expect(percent(1)).toBe('+1.0%');
    expect(percent(0)).toBe('+0.0%');
  });
});

describe('edge cases — section W of docs/QA-UI-PLAN.md', () => {
  it('an empty series projects without NaN', () => {
    const p = tightProjection([]);
    expect(Number.isFinite(p.hi)).toBe(true);
    expect(Number.isFinite(p.lo)).toBe(true);
    expect(axisPrices(p).every(Number.isFinite)).toBe(true);
  });

  it('a flat projection returns the midpoint rather than NaN', () => {
    // hi === lo would divide by zero. Every value maps to the vertical centre instead.
    expect(toPct({ hi: 100, lo: 100 }, 100)).toBe(50);
    expect(toPct({ hi: 100, lo: 100 }, 50)).toBe(50);
    const g = candleGeometry({ hi: 100, lo: 100 }, { open: 100, high: 100, low: 100, close: 100 });
    expect(Number.isFinite(g.bodyTopPct)).toBe(true);
    expect(Number.isFinite(g.wickHeightPct)).toBe(true);
    expect(g.bodyHeightPct).toBe(1.4);
  });

  it('a single candle projects without dividing by zero', () => {
    const one = [{ open: 10, high: 12, low: 8, close: 11 }];
    const p = tightProjection(one);
    // Range 4, a fifth is 0.8 — relative padding, not the old fixed 120.
    expect(p.hi).toBeCloseTo(12.8, 9);
    expect(p.lo).toBeCloseTo(7.2, 9);
    expect(Number.isFinite(candleGeometry(p, one[0]!).bodyTopPct)).toBe(true);
  });

  it('a zero-width box yields no negative column geometry', () => {
    for (const [w, n] of [[0, 12], [0, 0], [100, 0]] as const) {
      const { columnWidth, xOf } = columns(w, n, 6);
      expect(columnWidth).toBeGreaterThanOrEqual(0);
      expect(xOf(0)).toBeGreaterThanOrEqual(0);
    }
  });

  it('the axis is keyed by position, because a flat series repeats its labels', () => {
    const labels = axisLabels({ hi: 100, lo: 100 });
    expect(new Set(labels).size).toBe(1); // all five are the same string
    const src = fs.readFileSync(path.join(UI, 'charts', 'Candlestick.tsx'), 'utf8');
    expect(src).toMatch(/axisLabels\([^)]*\)\.map\(\(label, i\) =>/);
    expect(src).toMatch(/key=\{i\}/);
  });

  it('a grid cell lays its tile out on the axis the tile was written for', () => {
    // `StatTile` carries `flex: 1` so a ROW of tiles shares its width. `flex: 1` also sets
    // `flexBasis: 0`, so in a COLUMN container it zeroes the tile's HEIGHT instead — which
    // rendered the contract screen's 2x2 grid as four empty boxes with hairline gutters and
    // no text. The cell must therefore be a row.
    const src = sources().find((f) => f.rel === 'StatTile.tsx')!.src;
    const grid = src.slice(src.indexOf('export function StatGrid'));
    expect(grid).toMatch(/flexDirection:\s*'row'/);
  });

  it('a stat value never truncates — only its label may', () => {
    const src = fs.readFileSync(path.join(UI, 'StatTile.tsx'), 'utf8');
    // The Eyebrow takes numberOfLines; the Value must not.
    expect(src).toMatch(/<Eyebrow[^>]*numberOfLines=\{1\}/s);
    // The JSX element, not the `<Value>` mentioned in the docblock above it.
    const open = src.indexOf('<Value\n');
    expect(open).toBeGreaterThan(-1);
    const valueTag = src.slice(open, src.indexOf('>', src.indexOf('{value}')));
    expect(valueTag).not.toMatch(/numberOfLines/);
  });

  it('an empty series draws nothing — no invented price axis', () => {
    const src = fs.readFileSync(path.join(UI, 'charts', 'Candlestick.tsx'), 'utf8');
    expect(src).toMatch(/const hasData = series\.length > 0;/);
    expect(src).toMatch(/box\.width > 0 && hasData/);
  });
});

describe('the stop curtain — evidence, never a claim', () => {
  const src = stripComments(fs.readFileSync(path.join(UI, 'StopCurtain.tsx'), 'utf8'));

  /*
   * The badge may say CONFIRMED ON-CHAIN only where a real transaction hash was handed in. A placeholder,
   * a default or an `ellipsis` fallback here would be a fabricated receipt for the most consequential act
   * in the app — and the one screen whose entire argument is that you do not have to take its word.
   */
  it('shows the hash only when there is one, and only once the chain has confirmed', () => {
    expect(src).toMatch(/stopped && signature \?/);
    // No default value for the signature: absent stays absent.
    expect(src).not.toMatch(/signature\s*=\s*['"`]/);
    expect(src).not.toMatch(/signature\s*\?\?/);
  });

  /* Both ends of the hash: the leading bytes of two transactions look alike, and a truncation nobody can match is decoration. */
  it('truncates a hash from both ends, and leaves a short one alone', () => {
    expect(src).toMatch(/hash\.slice\(0, 8\)/);
    expect(src).toMatch(/hash\.slice\(-6\)/);
  });

  /* `stopped` is the chain's answer, not the app's intent, so neither state may be reached on a clock. */
  it('advances on the revoke, never on a timer', () => {
    expect(/setTimeout|setInterval|withDelay|withSequence/.test(src)).toBe(false);
  });
});

describe('the fill receipt — a signature is not an event until it says where', () => {
  const src = stripComments(fs.readFileSync(path.join(UI, 'FillReceipt.tsx'), 'utf8'));

  /*
   * The venue is the field that says what the signature means, and the receipt exists because it was the one being
   * left out. It must be drawn unconditionally — including the case where none was recorded, which says so in words.
   */
  it('always says something about the venue, never nothing', () => {
    expect(src).toMatch(/No venue was recorded/);
    expect(src).toMatch(/naming \?/);
  });

  /* The signature goes out whole: a truncation is what someone takes to an explorer and fails to find. */
  it('prints the signature in full', () => {
    expect(src).toMatch(/\{signature\}/);
    expect(src).not.toMatch(/shortSignature\(signature\)/);
  });

  /*
   * The arrival is keyed to the signature, not to mount. Opening a week-old run from the list must not animate its
   * receipt in, because that is the app saying a fill just landed.
   */
  it('arrives on the fill, not on the mount', () => {
    expect(src).toMatch(/arrivedFor\.current === signature/);
    expect(/setTimeout|setInterval|withRepeat|withSequence/.test(src)).toBe(false);
  });
});

describe('the allocation palette — a sector is not an outcome', () => {
  /*
   * The one product rule, in the one chart most likely to break it by accident. A donut wants eight distinct colours,
   * and the two most distinct ones left in this palette are the P&L pair — so a sector drawn in `up` green would read
   * as "the sector that made money", which is a claim the chart is not making.
   */
  it('never reaches for a P&L colour', () => {
    const pnl = [colors.up, colors.down, colors.candleUp, colors.candleDown];
    for (const hue of allocationPalette) {
      expect(pnl, `allocation palette uses a P&L colour: ${hue}`).not.toContain(hue);
    }
    expect(pnl).not.toContain(allocationUnknown);
  });

  it('is all distinct — two sectors the same colour is a legend that cannot be read', () => {
    expect(new Set(allocationPalette).size).toBe(allocationPalette.length);
  });

  /* Unclassified is the absence of an answer. A hue of its own would seat it in the legend as a peer of real sectors. */
  it('draws the not-known slice in a grey, not a hue', () => {
    expect(allocationUnknown).toBe(colors.switchOff);
    expect(allocationPalette).not.toContain(allocationUnknown);
  });
});
