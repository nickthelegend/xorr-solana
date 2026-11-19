/** The theme's colours for code that draws outside CSS (the chart canvas, SVG sparklines). Same values as globals.css. */
export const THEME = {
  up: "#30d158",
  down: "#ff453a",
  /** The one accent: the XORR mark and little else. */
  lavender: "#ab9ff2",
  mint: "#0dd87e",
  panel: "#0f0f12",
  /** The page ground and the primary ink, for the XORR mark's interlock gap and white stroke. */
  bg: "#000000",
  ink: "#f7f7f8",
  raise: "#1d1d21",
  /** The secondary series beside white (a second band on a bar, a second line): the grey ink. */
  second: "#a0a0aa",
  /** A third series, a darker grey. */
  third: "#5c5c66",
} as const;

/** An agent's face: one neutral grey ground for every agent (the server's own c1/c2 colours are not drawn), white initials. */
export const FACE_BG = "linear-gradient(135deg, #3b3b42, #1b1b1f)";
