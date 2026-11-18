/** The theme's colours for code that draws outside CSS (the chart canvas, SVG sparklines). Same values as globals.css. */
export const THEME = {
  up: "#30d158",
  down: "#ff453a",
  accent: "#ab9ff2",
  lavender: "#ab9ff2",
  mint: "#0dd87e",
  panel: "#0f0f12",
  /** The page ground and the primary ink, for the XORR mark's interlock gap and white stroke. */
  bg: "#000000",
  ink: "#f7f7f8",
  raise: "#1e1c25",
  /** The secondary series beside the accent (a second band on a bar, a second line): the phone's grey ink. */
  second: "#a0a0aa",
} as const;
