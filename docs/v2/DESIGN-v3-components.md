# XORR v3 components: from comps to React Native

The build plan for [DESIGN-v3.md](DESIGN-v3.md), for after Nick approves the comps. Nothing here is built yet.

> **Comps are pictures, not data.** Every number in `grokbot/runs/xorr-v3-design/comps/*-placeholder.png` is an
> illustrative design placeholder. ChatGPT also approximated the type: the comps lean mono-heavy, and the big figures
> render wider than Bai Jamjuree will. Follow this document's type tokens and use the comps for layout, parts and
> colour.

Stack (unchanged):
- React Native 0.86 on the New Architecture, Expo 57;
- `react-native-reanimated` 4.5, `react-native-gesture-handler` 2.32, `react-native-svg` 15.15 and `expo-haptics`.
- No new runtime dependency. Skia is **not** needed: every shape below is an SVG path, a View transform or an inset
  `boxShadow`.

## 1. Tokens (`src/ui/tokens.ts`)

Add the following, and keep `up`, `down`, `warn`, `accent` (= cobalt) and the agent gradients as they are:

```ts
const pad = {
  night: '#090B18',        // replaces bg #000000
  plate: '#11142A',        // replaces surface/surfaceAlt for cards and sheets
  plateRim: '#1C2142',     // 1px plate outline, X-cut edge; also the dark keycap face
  plateRimLip: '#12152C',  // dark keycap lip
  well: '#05060D',
  wellRim: 'rgba(143,160,255,0.10)',
  wellDot: 'rgba(233,236,248,0.04)',
  wellDotLit: 0.18,        // dot-matrix fill opacity under a trace
  ink: '#E9ECF8',          // replaces #FFFFFF as primary text
  ink2: '#9AA1C3',
  ink3: '#5C6386',         // ticks, tertiary text
  cobalt: '#3D6BFF', cobaltLip: '#2440B8', cobaltInk: '#FFFFFF',
  paper: '#F0EBDD', paperLip: '#C9C2AE', capInk: '#10132A',
  sky: '#8FC8FF', skyLip: '#5E9BD6',
  lavender: '#B7A6FF', lavenderLip: '#8574D6',
  bubblegum: '#FF9AD5', bubblegumLip: '#D46BAA',
  upLip: '#17A85A', downLip: '#C42E26',   // trade-side keycaps only
} as const;

export const shape = Object.freeze({
  plateRadius: 6, xCut: 14, xCutHero: 18,
  wellRadius: 4, dotPitch: 8, dotSize: 1,
  capRadius: 8, capLip: 4, capTravel: 3, capLipPressed: 1,
  tick: { pitch: 6, w: 1, short: 4, tall: 8, every: 5 },
  notch: 8,               // ticket notch radius
  perf: [4, 4] as const,  // perforation dash
  cursor: { w: 2, h: 18, blink: 530 },
});
```

- **Retire:** `radius.panel`, `panelLg`, `panelXl`, `sheet` and `sheetLg` as card radii, and the `full` radius on
  buttons, because there are no more pills. Keep `full` for the agent mark and avatars only.
- **`chart`:**
  - `candle.bodyRadius 3→0`, `wickWidth 1.6→1`;
  - add `chart.scrub.dimOthers: 0.45` and `chart.flag: { h: 18, cut: 5 }`;
  - drop `area.fillOpacityTop` (no gradient fill any more).
- **`size`:**
  - `capH: 56`, `capHSm: 48`, `capMini: 36`, `capSquare: 64`;
  - `tabCap: 56` (the tab keycap height);
  - `hit: 44` stays.

## 2. Fonts (`src/ui/fonts.ts`, `src/ui/type.ts`, `assets/fonts/`)

| File | Source |
|---|---|
| `BaiJamjuree-Regular.ttf`, `-Medium`, `-SemiBold`, `-Bold` | Google Fonts, OFL; add OFL.txt beside them |
| `DepartureMono-Regular.otf` | departuremono.com, OFL 1.1; add its licence |

- **`FONTS`** maps `400 / 500 / 600 / 700` to the Bai Jamjuree faces. Add `MONO_FONT = 'DepartureMono-Regular'`.
  Delete `DISPLAY_FONT` (Baloo 2) and the Inter files once nothing references them.
- **`type.ts` variants:** set every variant except the ones below in Bai Jamjuree.

  | Variant | Size | Weight | Tracking | Other |
  |---|---|---|---|---|
  | `display` | 44 | 600 | -0.88 | lineHeight 44 |
  | `title` | 26 | 600 | -0.26 | |
  | `heading` | 18 | 600 | | |
  | `body` | 15 | 400 | | lineHeight 21 |
  | `small` | 13 | 500 | | |
  | `label` | 11 | mono | **+0.88** | `textTransform: 'uppercase'` |
  | `readout` | 13 | mono | | |
  | `readoutLg` | 20 | mono | | |
  | `capLegend` | 12 | mono | +0.72 | uppercase |

- **`design-system.test.ts`** asserts the font map. Update it so that:
  - no Inter, Baloo, Geist or Inter Tight family is registered;
  - `label` and `capLegend` are mono;
  - figures in `numericVariants` are mono or go through `RollingNumber`.
- **`tnum`:** check on device whether Bai Jamjuree honours `fontVariant: ['tabular-nums']`. `RollingNumber` already
  lays out each digit in its own box, so big figures don't jitter either way.

## 3. New primitives (`src/ui/pad/`)

### `XCutPath(w, h, cut, r, corners)`, a pure function (`pad/xcut.ts`)
- Returns an SVG path `d` for a rectangle with radius `r` on its normal corners and a straight 45° cut of `cut` on
  each corner listed in `corners` (`'tr'`, or `['tr','bl']` for hero plates).
- Clockwise from `(r, 0)`: `H w-cut  L w,cut  V h-r  Q w,h w-r,h  H r  Q 0,h 0,h-r  V r  Q 0,0 r,0 Z`. Swap the `Q`
  for an `L` pair on any cut corner.
- **Test (`xcut.test.ts`):**
  - the path closes;
  - a 0 × 0 box returns an empty path;
  - `cut` is clamped to `min(w, h) / 3`;
  - the bounding box equals `w × h`.

### `<Plate>` (replaces `SheetCard`, the card part of `Row` groups, `StatTile` surfaces and `PositionCard`'s shell)
- Measures itself with `useMeasuredBox`, then draws an absolutely positioned `<Svg>` with
  `<Path d={XCutPath(...)} fill={plate} stroke={plateRim} strokeWidth={1} />` behind its children.
- Props: `hero` (cuts tr + bl, `xCutHero`), `padded` (16 / 20) and `tone` (`plate` or `night` for sheets).
- Children never sit under the cut: the top row reserves `xCut` of right padding when `cutGuard` is set (default
  on).
- Static, with no animation.

### `<Well>` (every live figure and chart)
- A View with `backgroundColor: well` and `borderRadius: 4`.
- Its depth is an inset shadow:
  `boxShadow: 'inset 0px 1px 0px rgba(0,0,0,0.65), inset 0px -1px 0px rgba(143,160,255,0.10)'`.
  RN's New-Architecture `boxShadow` supports `inset` on both platforms.
- The dot grid is an SVG `<Pattern>` of 1pt circles on an 8pt pitch at `wellDot`, in an absolutely positioned
  `<Svg>`. One pattern id per Well comes from `useId`.
- An optional `label` renders in the top-left as `type.label` in `ink2`.
- **States:**
  - **Loading:** the dots pulse 0.04 → 0.10 over `duration.pulse`, which replaces the grey skeleton bar.
  - **Empty:** "NO DATA YET" in `label` in the centre.
  - **Error:** a 2pt `warn` tick rail along the top, the message and a `Keycap kind="paper" size="sm"` **Retry**.
  - **Setup required:** the same shape with a cobalt Keycap.
  - Every state keeps the well's size, so nothing shifts.

### `<Keycap>` (replaces `Button`, `Pill`, `ChoiceChip`, `QuickAction`, `IconButton` and the `Segmented` thumb)
- Structure: an outer `Pressable` (hit ≥ 44) holding an outer View `height = faceH + capLip` filled with the lip
  colour (the side wall, radius 8). An `Animated.View` face (`height = faceH`, radius 8, face colour) sits at its top,
  with a top highlight from `boxShadow: 'inset 0px 1px 0px rgba(255,255,255,0.25)'`.
- **Legend:**
  - `icon` (a `<Legend>` glyph, 18pt) sits above `label` (`type.capLegend`), both top-left at a 10pt inset;
  - `align="center"` is for full-width primaries and the trade sides.
- **Kinds:**
  - `cobalt`, `paper`, `dark` (plateRim / plateRimLip), `sky`, `lavender`, `bubblegum`;
  - `up` and `down` (trade sides only; a lint test fails if any other screen uses them);
  - `ghost` (a 1px `plateRim` outline with no lip).
- **Sizes:** `lg` 56, `md` 48, `mini` 36, `square` 64 × 64.
- **States:** `selected` holds the face down at `capTravel` (used by tabs, segments and category keys), and
  `disabled` drops it to 40% opacity with the lip unchanged.
- **Motion** (UI thread, `pressed` shared value set from gesture-handler's `Gesture.Tap().onBegin/onFinalize`, so a
  press never waits on JS):
  - press-in: `translateY: withTiming(capTravel, { duration: 90, easing: easing })`;
  - release: `withSpring(0, { damping: 20, stiffness: 520, mass: 1, overshootClamping: true })` (≈160ms, no
    overshoot);
  - the face drop covers the lip by itself (the lip is a fixed back layer), so only `transform` animates;
  - `selectionTick()` fires on press-in via `runOnJS`;
  - reduced motion: the face jumps, with no timing or spring.

### `<KeycapRow>` and `<Selector>` (replace `Segmented`, `PillRow` and the category chips)
- An equal-width row of `mini` keycaps with an 8pt gap, all `dark`. The selected key turns its kind's colour (sky,
  lavender, paper or bubblegum) and stays down.
- An unselected category key carries a 3pt stripe of its colour along its top edge (comp 02).
- The selection change is instant on the face colour. The press motion supplies the feel.
- `accessibilityRole="tab"`, with `accessibilityState.selected`.

### `<TickRail>` (section dividers, progress and the scrub axis)
- An `<Svg height={8}>` of 1 × 4 ticks every 6pt, with every 5th tick 8pt tall, in `ink3`. It is drawn once per width
  (memoised by width).
- `label` cuts a gap in the centre for `type.label` (comp 01 "MOVERS", comp 02 "ALL PERPS · 8 VENUES").
- `progress` (0–1) lights ticks `cobalt` up to `floor(progress × n)` (the Get started rail, comp 01).
- `lit` is a shared value for the pull-to-search rail.

### `<TicketPlate>` (Crew call cards and fill receipts)
- `XCutPath` plus two semicircle notches of radius 8 cut into the left and right edges at `perfY`. Build it as one
  path with arc commands `A 8 8 0 0 0 ...`, so the notch is a real hole in the stroke and fill.
- A dashed perforation runs between the notches: `strokeDasharray={[4,4]}` in `plateRim`.
- Two slots: `head` (above the perforation) and `stub` (below).
- **Test:** the notch centres sit on the edges and `perfY` is clamped inside the plate.

### `<Legend>` icons (`src/ui/pad/legends.tsx`)
- One component, `name` plus `filled`, drawing hand-made SVG paths on a 20 × 20 grid. Strokes are 1.75 with
  `strokeLinecap="square"` and `strokeLinejoin="miter"`, at 0°, 45° and 90° only, plus circles.
- Set: `home`, `trade` (candles), `crew` (two heads), `agent` (the X with its spark), `search`, `bell`, `deposit` (↓),
  `send` (↑), `swap` (⇄), `pass` (×), `watch` (☆ drawn with straight segments), `copy`, `hold`, `dial`, `venue`, `clock`,
  `back`, `close`, `mic`, `arrow`, `check`, `people`.
- Replaces the stock icon imports on the surfaces in §4. `design-system.test.ts` should fail if a main-surface file
  imports `@expo/vector-icons`.

### `<BlockCursor>`
- A 2 × 18 cobalt View whose opacity toggles 1 → 0 every 530ms (`withRepeat(withSequence(withDelay(530,
  withTiming(0, {duration: 0})), withDelay(530, withTiming(1, {duration: 0}))), -1)`).
- It shows only while the input is focused and empty, and it is solid under reduced motion. It sits in every search
  and composer well.

## 4. Changed components, comp by comp

| Comp | Element | Component work |
|---|---|---|
| 01 Home | top bar mark | the X mark on a 40pt `square`-proportioned cobalt Keycap face (no lip in the header), beside the "XORR" wordmark in Bai Jamjuree 700. Search and bell are 44pt `dark` keycaps |
| 01 | balance hero | `<Plate hero>` › `<Well label="BALANCE · USDC">`. `RollingNumber` uses `display`, the change line uses `small` in `up` / `down`, and the trace is `<StepTrace>` (§5) on the right 45% |
| 01 | quick actions | `QuickAction` × 4 become `<Keycap size="square">`: Deposit cobalt; Trade, Send and Agent paper |
| 01 | Get started | `<Plate>`, `heading` plus `readout` "2/5", a `<TickRail progress>`, and rows as `<Row>` with hairline dividers. A done row gets a `check` legend in `up`, an open row a `paper mini` keycap |
| 01 | movers | a `<TickRail label="MOVERS">`, then one `<Plate>` of `<Row>`s. The leading mark becomes a 40pt category keycap tile (sky / lavender / bubblegum / paper) with two mono initials. **This replaces the asset-logo orbs on the main lists.** A 1px vertical rule splits the name from the figures |
| 01, 02, 06, 07 | tab bar | `TabBar` becomes a `<Plate>` holding 4 `dark` keycaps (`tabCap` 56) with `<Legend>` above `capLegend`. The active key is cobalt and selected (down). Keep the status dot as a 6pt mint square in the key's top-right |
| 02 Trade | category selector | `<Selector>` with stripes (comp 02 r2) |
| 02 | search | `<Well>` + `search` legend + placeholder + `<BlockCursor>`. `PullToFind` grows this same well (§6) |
| 02 | market rows | the movers row recipe, with a `readout` subline ("8 venues · up to 50x") |
| 03 Asset | header | a back `dark` keycap, `title` plus a `label` subline. The price sits in `<Plate>` |
| 03 | chart | `<Well>` containing `Candlestick` (§5), with the OHLC chip on a `<TickRail>` across the top of the well |
| 03 | range keys | `<Selector>` of `mini` keycaps 1H to 1M (all `dark`, selected cobalt) |
| 03 | stats | `<Plate>` › `StatRow` restyled as label-over-value cells with 1px vertical rules |
| 03 | sides | `ButtonPair` becomes two `lg` keycaps, `down` "SHORT" and `up` "LONG", centred |
| 04 Ticket | sheet | `BottomSheet` uses `<Plate tone="plate">` with an xCut top-right, a 40 × 4 grab bar in `plateRim`, and a close `dark` keycap |
| 04 | amount | `<Well>` with `display` amount and a `label` line. Keypad keys become `dark md` keycaps (not in the comp; same recipe) |
| 04 | leverage | `LeverageDial` is redrawn (§6). The readout well shows "5x" in `display` and "EST. LIQ" in `label` plus a `readout` value |
| 04 | ledger | `DetailRow` in `readout`: label in `ink2` on the left, value on the right, hairline rules |
| 04 | commit | `HoldButton` is redrawn as an `lg up` keycap, centred, framed by the charge ring (§6), with "Release to cancel" in `readout` `ink2` |
| 05 Discover | deck | `SwipeDeck` cards become `<Plate>` (xCut). The card body is a category keycap tag, `display` ticker, `label` subline, figure, `<Well>` + `<StepTrace>` with dot fill, and a two-cell stat strip |
| 05 | stamp | new `<Stamp>`: a mini keycap (cobalt "TRADE", paper "WATCH", dark "PASS") pinned to the card corner the throw heads toward, rotated −8°, opacity = `armedAt` (§6) |
| 05 | actions | the three deck buttons become `md` keycaps: Pass paper, Watch paper, Trade cobalt |
| 05 | filters | `<Selector>` with stripes, as in 02. (The comp shows the older all-colour row. **Build 02's version.**) |
| 06 Crew | messages | `MessageBubble` uses `<Plate>` with an xCut (top-right for others, and top-left for your own messages, mirrored). The handle is `heading` 15, with a `CALLER` mini cobalt tag |
| 06 | call card | `src/crew/CallCard.tsx` uses `<TicketPlate>`. The head holds the `label` "CALL · 2 MIN AGO", `title` with the side word in `up` / `down`, a category tag, and a 4-cell label-over-value strip in a `<Well>`. The stub holds a cobalt `lg` keycap "COPY AT MY SIZE" and a `readout` "42 COPIED" |
| 06, 07 | composer | `<Well>` + placeholder + `<BlockCursor>` + a 48pt cobalt square send keycap (plus a paper mic keycap in Agent) |
| 07 Agent | header | `AgentMark` 56pt with the `title` "Agent" and a `label` limits line |
| 07 | thread | user turn: a paper `<Plate>` (capInk text) on the right. Agent turn: a `<Plate>` on the left |
| 07 | tool call | new `<ToolCallLine>`: `readout` in `ink2` inside a 1px `plateRim` box, "> name(args)  0.4s". It is real: it shows only the agent's actual tool calls |
| 07 | quote chips | new `<QuoteChip>`: a `<Well>` row with a sky (stocks) / lavender (perps) `mini` keycap tag, `readoutLg` price and change in `up` / `down`. It is live-bound to `useCallPrices` / the quote store, and a missing quote shows "—" plus "no quote" |
| 07 | suggested actions | `md` keycaps: cobalt primary, paper secondary |
| 08 Predict | odds | `<Well>` with `display` "63%" and the `label` "CHANCE YES". The 24h move is shown in **points, in `ink2`, never green**: a probability is not P&L |
| 08 | share bar | new `<SegmentBar fraction>`: 26 segments, 4pt gaps, cobalt up to `round(f × 26)` and paper after |
| 08 | history | `<Well>` + `<StepTrace color={cobalt}>` with cobalt dot fill and a right-hand mono axis |
| 08 | position | `<Plate>` with `label` "YOUR POSITION", `readout` line and P&L in `up` / `down` |
| 08 | Yes / No | two `lg` keycaps: cobalt "YES 63c" and paper "NO 37c" (Yes / No are outcomes, not P&L, so they're not green and red) |

## 5. Data viz

- **`Candlestick.tsx`:**
  - bodies become `<Rect rx={0}>` and wicks 1pt;
  - the candle bloom shadow goes (`shadow.bloomUp` / `bloomDown` retire);
  - the last-price rule becomes `strokeDasharray={[3,3]}` in `ink3`, ending in `<PriceFlag>` (an `XCutPath` box,
    18pt high, `chart.flag.cut` 5, filled `up` / `down` at the last close's direction, text `readout` in `night`).
- **Scrub** (logic unchanged in `scrub.ts` / `feel.ts`):
  - the crosshair is a 1pt cobalt `Line` whose `x` is a `useAnimatedProps` on the snapped candle centre. It snaps,
    with no `withTiming`, as an LCD would;
  - other candles dim: one `Animated` `<G opacity>` for "all candles" at 0.45 while scrubbing, plus the active candle
    redrawn on top at 1. That is 2 layers, not N animated props;
  - the OHLC chip's `translateX` follows the crosshair on the UI thread, clamped to the well;
  - on release, the crosshair and chip fade out with `withTiming(0, {duration: 150})`.
- **`<StepTrace>`** (replaces `AreaChart`'s smooth line and `Sparkline`):
  - `line.ts` gains `stepPath(points)`, which emits `M x0 y0 H x1 V y1 H x2 …` (step-after). Unit-test it next to
    `line.test.ts`;
  - stroke 1.5 (1.25 for sparklines);
  - **the dot-matrix fill:** the well's `<Pattern>` at `wellDotLit` opacity in the trace colour, clipped by
    `<ClipPath>` to the area under the step path. There is no gradient;
  - the colour is `up` / `down` for a price's own direction over the window, `cobalt` for a balance trace and for
    probabilities;
  - the draw-in keeps `duration.draw` (450ms) as a `strokeDashoffset` reveal on the arrival curve.
- **`AllocationDonut`, `Ring`:** off the main surfaces. Allocation uses `<SegmentBar>` stacks. The donut stays
  only on `/allocation`, restyled with 2pt gaps.

## 6. The four novel interactions

All logic modules stay as they are: `dial.ts`, `holdToCommit.ts`, `swipeIntent.ts`, `scrub.ts`, `haptics.ts` and the
pull threshold in `PullToFind`. Only the drawing and the motion change.

### Leverage dial (`LeverageDial.tsx`)
- **Knob:** a 132pt `Animated.View` rotated by `rotation` (deg) via `useAnimatedStyle`. Rotating the View is cheaper
  than animating SVG. Inside it, a static `<Svg>`:
  - a radial-free flat disc `#141832` with a 1pt `plateRim` ring;
  - **48 knurl ticks**: `Line`s from r = 60 to r = 66, 1pt, `ink3`, every 7.5°;
  - the indicator notch: a 4 × 18pt cobalt `Rect` at 12 o'clock.
- **LED arc:**
  - one static `<Svg>` around the knob with `steps.length` segments on a 270° sweep (`SWEEP` from `dial.ts`), each a
    6 × 12pt `Rect` rotated to `angleOf(i, count)` at r = 82;
  - each segment is a tiny `LedSegment` component with `useAnimatedProps` on `fill-opacity`, reading the shared
    `index`:
    - lit (`i ≤ index`): opacity 1 instantly. An LED switches; it doesn't fade in;
    - turning off: `withTiming(0.15, {duration: 120})`, the afterglow;
  - colour: `cobalt`, or `warn` when `steps[i] ≥ 0.6 × cap` (the existing rule).
- **Labels:** `readout` at the detent steps only (1x, 2x, 5x, 10x, 20x, 50x and the cap), placed at r = 104.
- **Gesture** (unchanged maths, all worklets on the UI thread):
  - `Gesture.Pan` turns `fingerAngle` → `turnBetween` → `rotation` 1:1;
  - the index changes when `indexAt(rotation)` changes, and fires `selectionTick`, `detentTap` or `edgeTap` through
    `runOnJS`.
- **Release:** `rotation = withSpring(angleOf(index), { damping: 24, stiffness: 380, overshootClamping: true })`.
- **Reduced motion:** the rotation sets directly and the LEDs switch with no afterglow.
- **Readout:** a `<Well>` beside it. "Est. liq" still says it is waiting until the live quote at the new size arrives.
  It never estimates on its own.

### Hold-to-confirm charge ring (`HoldButton.tsx`)
- An `lg` keycap, centred, inside a 10pt frame. The ring is **36 segments** on the frame's rectangular perimeter
  (12 per long edge, 6 per short edge):
  - each is a 10 × 5pt `Rect` (rotated 90° on the short edges);
  - positions are precomputed once in `pad/perimeter.ts` from the measured frame (pure, so it can be tested: the
    segments are evenly spaced, the first sits at the top-left and the order is clockwise).
- **Clock:** `progress` (0→1) runs `withTiming(1, { duration: HOLD_MS, easing: Easing.linear })` from `onBegin`. The
  timing stays linear on purpose (motion.ts, HOLD).
- **Each segment** gets `useAnimatedProps`:
  - `opacity = interpolate(progress × N − i, [0, 2.4], [0.16, 1], Extrapolation.CLAMP)`. At 600ms / 36 ≈ 16.7ms per
    segment, that gives about a 40ms fade-in per segment;
  - its colour is `paper` (the white-cream lit LED) over the `up` keycap.
- **Haptics:** `chargeTap(0)` at 1/3 and `chargeTap(1)` at 2/3, fired from a `useAnimatedReaction` on progress
  crossing (existing).
- **Released early:** `progress = withTiming(0, { duration: 180, easing })`, so the ring drains counter-clockwise.
- **Commit at 1:**
  - a flash: one `Animated.View` overlay over the whole frame, opacity 0 → 0.35 → 0 over 120ms, in `paper`;
  - the keycap face goes to `capTravel` and holds;
  - `heavyTap()` fires and `onCommit` runs on JS.
- **Reduced motion:** every segment is lit while the press is down and the commit still needs the full `HOLD_MS`,
  which is the existing rule.
- The "Release to cancel" label never moves.

### Discover deck (`SwipeDeck.tsx`)
- The card is `<Plate>` (xCut tr).
- **Transform on the UI thread:**
  - `translateX/Y` follow the pan;
  - `rotate = interpolate(dx / width, [-1, 1], [-8, 8])` deg. This replaces the current tilt range, and the
    thresholds stay in `swipeIntent.ts`.
- **`<Stamp>`:** absolutely positioned at the leading top corner, rotated −8° (right) or +8° (left), with opacity =
  `armedAt(dx, dy, width, mask)` and scale `interpolate(armed, [0,1], [0.9,1])`. The direction picks the label and
  kind: right TRADE cobalt, left PASS paper, up WATCH paper. One `selectionTick` fires when it arms (existing).
- **Throw:** `withTiming(off-screen, arrival(duration.slow))` (250ms, ease-out). The arrival curve stays, with no
  spring.
- **The card underneath:** `scale` 0.94 → 1 and `translateY` 8 → 0 on `arrival(duration.enter)` (280ms) as the top
  card leaves. The third card peeks at 0.88 and 16pt.
- **Settle back:** `timing(duration.base)` (unchanged).
- **Reduced motion:** a throw is an instant swap, nothing tilts, and the stamp shows at full opacity on arm.

### Pull-to-search (`PullToFind.tsx`)
- The revealed element becomes the search `<Well>`: its height follows `clamp(pull, 0, 84)`, and its inner
  `<TickRail lit>` lights ticks in proportion (`lit = pull / 84`, UI thread).
- At ≥ 84pt the rail completes, the `<BlockCursor>` goes solid and `detentTap()` fires once. On release it opens Find
  (unchanged).

## 7. Motion policy changes (`src/ui/motion.ts`)

- **Add:**
  - `PRESS_IN = { duration: 90, easing }`;
  - `CAP_SPRING = { damping: 20, stiffness: 520, mass: 1, overshootClamping: true }`;
  - `KNOB_SPRING = { damping: 24, stiffness: 380, mass: 1, overshootClamping: true }`;
  - `AFTERGLOW = 120` and `FLASH = 120`.
- **Amend the header.** "No spring, bounce or overshoot anywhere" becomes "no bounce or overshoot anywhere; a spring
  is allowed only for a physical part settling (keycap, knob), and only with `overshootClamping`". **This needs Nick's
  sign-off with the comps.**
- Everything else stays: the 150 / 180 / 250 interaction scale, `enter` 280, `draw` 450, `HOLD_MS` 600 and
  `ReduceMotion.System` on every timing and spring.
- **Runs on the UI thread:**
  - keycap press and release;
  - the dial's rotation, index and LED states;
  - the hold progress and segments;
  - the deck's transform and stamp;
  - the scrub's crosshair, dimming and chip;
  - the pull height and rail;
  - the cursor blink.
- **JS gets only the events:** haptics via `runOnJS`, commit, throw direction and open Find.

## 8. Order of work (each step is one commit, with tests green)

1. Tokens, fonts and type. Swap the background to `night` and the ink to `#E9ECF8`. Update `design-system.test.ts`.
2. `pad/xcut.ts`, `perimeter.ts` and `line.ts stepPath` with unit tests. Then `Plate`, `Well`, `Keycap`, `TickRail`,
   `TicketPlate`, `Legend`, `BlockCursor`, `Selector`, `SegmentBar` and `Stamp`, with a `/_dev/pad` gallery screen.
3. Swap `Button`, `Pill`, `QuickAction`, `IconButton` and `Segmented` call sites for `Keycap` / `Selector`, and
   `TabBar` for the keycap row.
4. Home and Trade (comps 01 and 02).
5. Charts: `Candlestick`, `StepTrace`, the scrub chip and the price flag (comp 03).
6. The order sheet: dial, ledger and charge ring (comp 04).
7. The Discover deck and stamp (comp 05), then pull-to-search.
8. The Crew room and `CallCard` ticket (comp 06), and Agent (comp 07).
9. Predictions (comp 08), then the remaining screens on the same parts.
10. QA:
    - screenshots at 375 against the comps;
    - `pick.py sheet --log xorr-mobile-v3`;
    - the dribbble-frontend checklist: 44pt targets, contrast, reduced motion, and empty / loading / error states on
      every well.

## 9. Rules carried over

- Green and red mean only P&L, candles and trade sides; `design-system.test.ts` already enforces it. Probabilities,
  selection and categories never use them.
- Every number on screen is live, or reads Loading / Empty / Setup required. The comps' figures are placeholders and
  are never copied into code or fixtures.
- Comps stay in `grokbot/runs/xorr-v3-design/`, never in this repo.
