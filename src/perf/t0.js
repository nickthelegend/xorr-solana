/**
 * The first line of JavaScript the app runs, timed, so a development build can say how long it took from here to the
 * first painted Home (src/perf/probe.ts). It reads a clock and sets one global; it captures nothing else, so it may sit
 * above the polyfills in index.js without taking a global they install.
 */
globalThis.__XORR_T0 = Date.now();
