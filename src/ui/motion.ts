/**
 * motion.ts — the motion policy.
 *
 * Rewritten 2026-09-12 to the product owner's reference video. There are two kinds of motion now,
 * with different rules:
 *
 *   INTERACTION — a control the user touched: Switch, Segmented, the chat sheet going down. Platform default
 *   easing, the 150/180/250 scale, no overshoot. Unchanged.
 *
 *   ARRIVAL — a screen appearing. Sections rise into place one after another, a chart draws itself
 *   left to right, a figure's digits roll in. Ease-out, `duration.enter` / `duration.draw`, staggered
 *   so the eye reads top to bottom. Screens get it from `<Rise>` and `<RollingNumber>`, never from
 *   reanimated's builders directly.
 *
 * The Messages drawer rises on the arrival curve over `duration.enter` (2026-09-16): the one sheet that crosses the whole
 * height of the screen, where 250ms on the interaction curve read as a cut. The tab bar moves with it.
 *
 * And, since 2026-09-14, one gesture with a motion of its own:
 *
 *   HOLD — the stop filling while a finger stays on it (FEATURES.md #3). Linear over `HOLD_MS`,
 *   because the fill is the hold's clock drawn and has to reach the end at the moment the commit
 *   happens: an eased fill looks nearly done a third of the way in, and teaches a thumb to let go
 *   early. Off the interaction scale for the reason arrival is — it answers a finger kept down, not a
 *   tap. `<HoldButton>` is the one place it is made.
 *
 * What did not change: no spring, bounce or overshoot anywhere; every animation collapses to an
 * instant state change under reduced motion; and no figure ever shows a value it does not have.
 * Digits roll in AT their true value — nothing counts through numbers the market never printed.
 */
import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { Easing, ReduceMotion, withDelay, withTiming, type WithTimingConfig } from 'react-native-reanimated';
import { HOLD_MS } from './holdToCommit';
import { duration } from './tokens';

/**
 * The interaction easing: the platform default. CSS `ease` is `cubic-bezier(.25,.1,.25,1)`, which is
 * exactly `Easing.inOut(Easing.ease)`.
 */
export const easing = Easing.inOut(Easing.ease);

/** The arrival easing: quick out of the gate, settling gently — how a sheet comes to rest. */
export const easeOut = Easing.out(Easing.cubic);

/**
 * A timing config. Pass `reduced` from `useReducedMotion()` and the transition collapses to an
 * instant state change — the colour or position alone still carries the meaning.
 *
 * Seed a shared value with the current state and drive it from a `useEffect` with this, rather than
 * returning `withTiming` out of a `useDerivedValue` — the latter starts at 0 and animates to the
 * current state on mount, which is an entrance on a control that has not changed.
 */
export function timing(ms: number, reduced: boolean): WithTimingConfig {
  return { duration: reduced ? 0 : ms, easing };
}

/** The same, on the arrival curve. */
export function arrival(ms: number, reduced: boolean): WithTimingConfig {
  return { duration: reduced ? 0 : ms, easing: easeOut };
}

/** The beat between one arriving element and the next. */
export const STAGGER = 60;

/**
 * The arrival of the `index`-th element of a screen, as a 0 → 1 progress for `<Rise>` to draw from.
 *
 * A timing, not reanimated's `entering` builders. Those animate through CSS on the web, which takes a
 * named curve or a bezier and nothing composed: `Easing.out(Easing.cubic)` logged "Selected easing is
 * not currently supported on web" on every screen and arrived linearly. Every named web curve is an
 * ease-in, and a bezier of our own is the custom curve this policy does not allow (a86d8a0 tried one,
 * and CI said so). A timing runs `easeOut` itself, so the web and the phone arrive the same way.
 *
 * `ReduceMotion.System` as well as the flag: `useReducedMotion` answers asynchronously, so on the very
 * first mount it still reads false. Reanimated asks the OS itself when the animation starts, and
 * finishes it at once.
 */
export function riseTo(index: number, reduced: boolean) {
  return withDelay(
    reduced ? 0 : index * STAGGER,
    withTiming(1, { ...arrival(duration.enter, reduced), reduceMotion: ReduceMotion.System }),
    ReduceMotion.System,
  );
}

/*
 * ## The 2026-11-19 additions — five small primitives, so the whole app arrives the same way
 *
 * The owner asked for an app with a lot of motion, all of it done well. "A lot" is safe only if every screen gets it
 * from the same handful of primitives, so each one below has ONE job, a timing from the existing scale, a
 * reduced-motion off-switch, and moves only transform and opacity on the UI thread. None of them delays a tap: what
 * they wrap takes touches from its first frame.
 *
 *   ListRise   rows of a list arriving, `ROW_STAGGER` apart, the beat capped at `ROW_CAP` rows
 *   PopIn      a mark settling once: a medal, a crest, a verdict, a badge, the avatar just picked
 *   MessageIn  a message that arrived while the room was open, sliding up `MESSAGE_RISE`
 *   TabFade    a tab's content fading in when the tab changes (never on the first tab)
 *   Float      hero art on an empty state or an onboarding card, drifting `FLOAT_TRAVEL`
 */

/**
 * The beat between one ROW of a list and the next. Tighter than `STAGGER`: a row is a line, not a section, and at 60
 * apart a twelve-row list would still be arriving after the person had started reading it.
 */
export const ROW_STAGGER = 35;
/** The stagger stops growing here: row 10 and every row after it arrive on the tenth beat, so no list arrives slowly. */
export const ROW_CAP = 10;
/** Past this many rows a row is below the fold on any phone, so it is simply there — no shared value spent on it. */
export const ROW_ANIMATED = 20;
/** How far a row travels: about half a section's rise, because a row is about half a section's height. */
export const ROW_RISE = 12;

/**
 * The arrival of the `index`-th row of a list that itself arrives on beat `from` of its screen: the screen's
 * stagger to reach the list, then the row stagger down it, capped. Same curve and length as `riseTo`.
 */
export function listRiseTo(index: number, from: number, reduced: boolean) {
  const beat = from * STAGGER + Math.min(index, ROW_CAP) * ROW_STAGGER;
  return withDelay(
    reduced ? 0 : beat,
    withTiming(1, { ...arrival(duration.enter, reduced), reduceMotion: ReduceMotion.System }),
    ReduceMotion.System,
  );
}

/**
 * How far a mark grows past its size as it pops in. The one place anything goes past its final state, argued in
 * animations.md ("A mark that pops"): it is never a control and never a value — rule 4's worry, an overshoot that
 * says "still settling", cannot apply to a medal — and it settles in two eased timings, not a spring.
 */
export const POP_PEAK = 1.06;

/** A message that arrived while its room was open slides up this far as it fades in. Small: it is a line of chat. */
export const MESSAGE_RISE = 8;

/**
 * How far hero art drifts up and back. At most 4pt over `duration.breathe` each way (a 7.2s round trip), so it reads
 * as the art being alive rather than moving — the orb's breathing, applied to a picture.
 */
export const FLOAT_TRAVEL = 4;

/**
 * The hold's fill, on `<HoldButton>`: linear over the whole hold, so the fill and the commit arrive together.
 *
 * Under reduced motion the fill is simply there once the press lands. The press is still held for the commit, so the
 * state shows without the movement. `ReduceMotion.System` as well, for the first mount `riseTo` describes.
 */
export function holdFill(reduced: boolean): WithTimingConfig {
  return { duration: reduced ? 0 : HOLD_MS, easing: Easing.linear, reduceMotion: ReduceMotion.System };
}

export { duration };

/** Tracks the OS "reduce motion" setting for the life of the component. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((on) => {
      if (alive) setReduced(on);
    });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  return reduced;
}
