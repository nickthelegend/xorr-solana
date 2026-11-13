# XORR v3 design direction: "The Pad"

Status: **proposal for Nick's approval** (2026-11-13). Nothing in the app changes until he signs off.
Comps: `grokbot/runs/xorr-v3-design/comps/xorr-v3-<nn>-<screen>-placeholder.png`, sheet `grokbot/runs/xorr-v3-design/comps-sheet.jpg`.
They are generated pictures, kept outside the repo. Implementation plan: [DESIGN-v3-components.md](DESIGN-v3-components.md).

> **Every number in the comps and in this document's examples is an illustrative design placeholder, not data.**
> Prices, balances, P&L, percentages, member counts, volumes and odds were made up to fill the layout. The built app
> shows only live figures, or an honest Loading / Empty / Setup required state.

## Why a new direction

Nick's verdict on the 2026-11-13 build (`runs/xorr-v2-ui-novel/screens/sheet.jpg`): the components and the new
interactions "look AI generated slop". He's right, and the sheet shows why:

- **Interchangeable parts.** Grey rounded cards on true black, circular icon buttons (Deposit / Trade / Send / Agent),
  pill segments and pill CTAs, stock line icons, centred headings. Any wallet on Dribbble has the same kit.
- **The novel interactions have no look of their own.** The leverage dial is a thin ring with a "2×" in it. The
  hold-to-confirm is a red pill. The Discover card is a green gradient rectangle. They feel physical in the hand, but
  they look flat on screen.
- **Nothing says XORR.** With the logo hidden, you couldn't tell it from any other dark fintech app.

## Concept: the app is the pad

XORR is the only trading app in its category with its own hardware: **xorrpad**, a cobalt desk pad with pastel
keycaps, a knurled knob and a small LCD (`assets/pad/xorrpad-hero.png`). v3 makes the phone app the pad's other half.
Every screen is built from the same parts as the pad:

| Pad part | App part |
|---|---|
| Cobalt anodised chassis | the brand colour and the primary keycap; the night background is the chassis' shadow |
| Pastel keycaps with a visible side wall | every action is a **keycap**: a flat face over a darker lip, which sinks when pressed |
| The LCD in its bezel | every live figure (balance, price, chart, odds) sits in a recessed **well** with a pixel-mono readout |
| The knurled knob | the leverage dial is literally that knob, with an LED arc around it |
| The X of the wordmark | the **X-cut**: every raised plate has one 45° chamfered corner, the X's diagonal stroke |
| Panel screen-printing | **tick rails** (rulers of 1px ticks) are the section dividers, the progress bars and the scrub axis |

**Why this and not the other options:**

- *Instrument panel / trading floor* reads as Bloomberg cosplay and is already Yaksok's terminal look.
- *The X mark alone* gives one detail but not a whole component language.
- *The pad* gives a full parts kit: surface, control, readout, dial, divider and corner. It is literally ours (we
  built the hardware), and it explains the novel interactions. A dial you turn, a key you hold and a deck you throw are
  physical gestures, so they get physical parts.

**The rule that keeps it from becoming skeuomorphic kitsch:** the parts are flat and front-on, like a well-printed
spec
sheet of the pad, not 3D renders. There is depth in exactly two places: the keycap lip (4pt) and the well's inset
(1pt). There are no textures except the well's faint dot grid, and no bevels, gloss or fake metal, except the knob's
knurl ticks.

The layout stays with the category leaders, as the dribbble-frontend rule requires. Home and the asset page follow
Robinhood, perps and the order ticket follow Hyperliquid, predictions follow Polymarket, the Crew room follows
Telegram and the agent follows ChatGPT. The current app already has those layouts. v3 is a new finish, not a new
information architecture.

## Type

| Role | Face | Use |
|---|---|---|
| Sans (UI + figures) | **Bai Jamjuree** 400 / 500 / 600 / 700 (Google Fonts, OFL) | headings, body, buttons, the big balance and prices |
| Mono (LCD) | **Departure Mono** 400 (OFL, departuremono.com) | labels in caps, tickers, readouts inside wells, chart axes, ledger values, tool calls |

- **Why.** Bai Jamjuree is squarish, with flat cut terminals, and reads like the legends engraved on a panel. It is
  technical without the gamer look of Chakra Petch or Oxanium. Departure Mono is a pixel-grid monospace that looks
  like the pad's LCD, and it stays legible at 11pt.
- **Checks.** Both passed `pick.py check` against `grokbot/BRANDS.md` and every picks log. Neither font is used by
  another product. This replaces Inter and Baloo 2. No Inter, Inter Tight or Geist anywhere.
- **Scale (pt):**
  - display 44 / 600 / -0.02em / 1.0;
  - title 26 / 600 / -0.01em;
  - heading 18 / 600;
  - body 15 / 400 / 1.4;
  - small 13 / 500;
  - mono label 11 / caps / +0.08em;
  - mono readout 13 and 20.
- **Figures.** Align figures in lists and ledgers in Departure Mono, which is fixed-width by nature. Big
  Bai Jamjuree figures go through `RollingNumber`'s per-digit boxes, so they don't jitter whether or not the face has
  `tnum`. Check `tnum` when the font is loaded.

## Palette

| Token | Hex | Use |
|---|---|---|
| `night` | `#090B18` | background: cobalt-tinted black, the chassis in shadow. Not true black any more |
| `plate` | `#11142A` | raised surfaces (cards, sheets, the tab plate) |
| `plateRim` | `#1C2142` | 1px plate outline and the X-cut edge |
| `well` | `#05060D` | recessed LCD wells |
| `wellRim` | `rgba(143,160,255,0.10)` | the well's lower lip highlight |
| `ink` | `#E9ECF8` | primary text |
| `ink2` | `#9AA1C3` | secondary text |
| `ink3` | `#5C6386` | tertiary, tick marks |
| `cobalt` | `#3D6BFF` | brand, primary keycap face, selection, focus (kept from v2) |
| `cobaltLip` | `#2440B8` | primary keycap side wall |
| `paper` | `#F0EBDD` | secondary keycap face (the pad's cream keys) |
| `paperLip` | `#C9C2AE` | its side wall |
| `capInk` | `#10132A` | legend ink on light keycaps |
| `sky` | `#8FC8FF` | Stocks keycap |
| `lavender` | `#B7A6FF` | Perps keycap (the existing brand lavender) |
| `bubblegum` | `#FF9AD5` | Memes keycap |
| `up` / `down` | `#2BD87A` / `#FF453A` | **profit/loss, candles and trade sides only** (the v2 law stands) |
| `warn` | `#E8C64A` | high-leverage LED segments, caution notes |

- **Category keycaps.** Predictions use the `paper` keycap, and Crew and Agent use `cobalt`. The pad's
  keycap pastels are category colours, never outcome colours.
- **Clash check.** `pick.py check` found no clash with the night, ink, cobalt, paper or pastel values. The cream had
  to move twice (`#F3F1EA` and `#EFEBDF` were taken) to reach `#F0EBDD`.

## Component language

### Plates (cards and sheets)
- Radius 6pt on three corners. The **top-right corner is cut at 45°**, 14pt along each edge. That is the X-cut.
- Hero plates (the Home balance, the order sheet) also cut the bottom-left corner, so the two cuts read as the X's
  diagonal.
- 1px `plateRim` outline, no shadow and no blur.
- Padding 16pt; 20pt for hero plates.

### Wells (LCD readouts)
- Radius 4pt, fill `well`, inner shadow 1pt dark at the top and a 1px `wellRim` highlight at the bottom, so it sits
  *into* the plate.
- A dot grid fills it: 1px dots on an 8pt pitch, `ink` at 4%.
- Every live figure lives in a well: balance, price, chart, odds and the leverage readout.
- A mono caps label sits in the well's top-left corner, like the pad's screen.

### Keycaps (every button)
- A flat face (radius 8pt) over a **4pt lip** in the darker shade. A 1px highlight runs along the face's top edge
  (white at 25%).
- The legend is set like a printed keycap: glyph plus a mono caps label, **top-left aligned**, never centred.
  - Exception: a full-width primary key centres its label, because it reads as a spacebar.
- Pressed, the face drops 3pt and the lip shrinks to 1pt. Selected keys (tabs, segments) *stay* down.
- Sizes:
  - 56pt tall for primary;
  - 48pt for secondary;
  - 64 × 64pt squares for the Home key row;
  - 36pt mini keys for the timeframe and category selectors.
  - Hit area is always at least 44pt.
- Kinds: cobalt (primary), paper (secondary), the category pastels, up / down (trade sides only), and ghost (outline
  only, for destructive secondaries).
- **There are no pills and no circular icon buttons.**

### Tick rails
- A 1px tick every 6pt, with every 5th tick 8pt tall and the rest 4pt, in `ink3`.
- They are used as:
  - section dividers, with the section label in mono caps sitting *on* the rail;
  - progress (lit ticks turn cobalt);
  - the chart's scrub axis;
  - the amount ruler in the order sheet.

### Notches and perforations
- A Crew **call card** is a ticket: two 8pt semicircle notches on its sides, joined by a dashed perforation that
  separates the call from its Copy action. Copying a call is tearing off your stub.
- Fill receipts use the same shape.

### Icons: "legends"
- A custom set on a 20pt grid with 1.75pt strokes, square caps and mitre joins. Only 0°, 45° and 90° angles, plus
  full circles.
- Drawn as if screen-printed on a keycap: outline when idle, filled when active.
- The core set covers home, trade, crew, agent, search, bell, deposit, send, pass, watch, copy, hold, dial, venue,
  clock and back.
- No third-party icon library glyphs ship in the main surfaces.

### Data viz
- **Candles:** square-cornered bodies (radius 0), 1px wicks, `up` / `down`. They sit in a well over the dot grid.
- **Price axis:** right-hand, in Departure Mono 11.
- **Last price:** a dashed rule ending in a **chamfered flag** (an X-cut tag) that holds the price.
- **Line and area:**
  - A **stepped line** (1.5pt), like an LCD trace.
  - No gradient fill. The area under the line is a **dot-matrix fill**: the well's dot grid brightened to 18% below
    the line.
  - Sparklines are the same trace at 1.25pt.
- **Scrub:** a 1px cobalt crosshair snaps to each candle. A mono readout chip (O / H / L / C) rides the tick rail along
  the top of the well, and candles other than the one under the finger dim to 45%.
- **Shares and allocation:** segmented bars with 2pt gaps; never smooth donuts on the main surfaces.

### Inputs
- An input is a well with a mono caps label above it. The text is Bai Jamjuree 17.
- It has a **block cursor**: a 2 × 18pt cobalt bar, blinking 530ms on and 530ms off, or solid under reduced motion.
- Search is a well with the search legend and the block cursor. Pull-to-search grows that same well.

### Navigation
- The tab bar is a **row of keycaps in a plate**: Home, Trade, Crew and Agent. The active key is cobalt and stays
  down, and the rest are dark keys with ink legends.
- The bar sits 8pt above the home indicator, full width minus the gutter.

## Motion language

Physical, short and critically damped. Springs are allowed only with `overshootClamping: true`, which keeps v2's
"no bounce, no overshoot" rule. Everything runs on the UI thread, and everything collapses to an instant state change
under reduced motion.

| Part | Motion |
|---|---|
| Keycap press | face down 3pt / lip 4→1 in 90ms on press-in. On release it springs back (damping 20, stiffness 520, clamped), about 160ms. A selection tick fires on press-in |
| Leverage dial | the knob follows the finger 1:1. LED segments switch on and off per step (an LED doesn't fade in; a segment turning off has a 120ms afterglow). On release it springs to the step (damping 24, stiffness 380, clamped). Detents knock harder at 2×, 5×, 10×, 20× and 50×, and the cap knocks hardest (existing `dial.ts` / `haptics.ts`) |
| Hold-to-confirm ring | 36 perimeter segments light clockwise from the top-left, linear over `HOLD_MS` (600ms, unchanged), each with a 40ms fade-in. Haptics charge at 1/3 and 2/3 (`chargeTap`). Released early, the segments drain in reverse over 180ms. On commit the ring flashes paper-white for 120ms, the key sinks fully and `heavyTap` fires |
| Discover deck | the card follows the finger and tilts with dx / width × 8°. A keycap stamp (PASS / WATCH / TRADE) rises from the corner the card heads toward, its opacity tracking `armedAt`. Thrown, it leaves on the arrival curve (250ms) and the next card rises from 0.94 scale and 8pt down over 280ms |
| Chart scrub | the crosshair snaps from candle to candle with no tween, as an LCD would. The readout chip tracks the finger with no lag. A tick fires per candle, a detent at round levels and an edge at the high or low (existing `feel.ts`). On release the crosshair fades out over 150ms |
| Pull-to-search | the search well grows out of the top with the pull, and its tick rail fills. At 84pt the rail completes, the cursor goes solid and a detent fires. Release to open Find |
| Arrival | unchanged from v2: sections rise in, staggered by 60ms over 280ms, and figures roll in at their true values |

## Unmistakably XORR at thumbnail size

At 64px wide, a screen still shows:

1. a cobalt key and a cream key with **visible lips**;
2. one **diagonal cut** in a top-right corner;
3. **recessed dark windows** holding mono figures;
4. the **keycap row** at the bottom.

No other product in `BRANDS.md` uses keycaps, X-cut plates or LCD wells, and none pairs cobalt with cream. The pad and
the app now look like one product photographed twice.

## What stays from v2

- The layouts, routes and every behaviour, including the dial steps, `HOLD_MS`, swipe thresholds and scrub feels.
- The P&L colour law, real-data-only and reduced-motion support.
- The agent mark (it moves onto a cobalt keycap face on the tab bar).
