/**
 * The guided walkthrough's state and its targets (2026-11-20).
 *
 * Screens wrap the things the walkthrough points at in `<TourTarget id>`; each registers its view here. The overlay
 * measures the current step's target in window coordinates when the step opens, so it always lights where the thing
 * is now, not where it was when it mounted.
 */
import type { View } from 'react-native';
import { create } from 'zustand';
import { TOUR_STEPS } from './steps';

export interface TourRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface TourState {
  active: boolean;
  step: number;
  start: () => void;
  next: () => void;
  back: () => void;
  stop: () => void;
}

export const useTour = create<TourState>((set, get) => ({
  active: false,
  step: 0,
  start: () => set({ active: true, step: 0 }),
  next: () => {
    const { step } = get();
    if (step < TOUR_STEPS.length - 1) set({ step: step + 1 });
  },
  back: () => set({ step: Math.max(0, get().step - 1) }),
  stop: () => set({ active: false, step: 0 }),
}));

/** Starts the walkthrough from outside React (the /tour link, the You tab). */
export const startTour = () => useTour.getState().start();

type ViewRef = { current: View | null };
const targets = new Map<string, ViewRef[]>();

/** Registers a target view; returns its unregister. Several mounts of one id keep the latest first. */
export function registerTarget(id: string, ref: ViewRef): () => void {
  targets.set(id, [ref, ...(targets.get(id) ?? []).filter((r) => r !== ref)]);
  return () => {
    const left = (targets.get(id) ?? []).filter((r) => r !== ref);
    if (left.length) targets.set(id, left);
    else targets.delete(id);
  };
}

function measureOne(ref: ViewRef): Promise<TourRect | null> {
  const view = ref.current;
  if (!view) return Promise.resolve(null);
  return new Promise((resolve) => {
    view.measureInWindow((x, y, width, height) =>
      resolve(width > 0 && height > 0 ? { x, y, width, height } : null),
    );
  });
}

/** The target's place on screen now, from the first of its mounts that is laid out; null when none is. */
export async function measureTarget(id: string): Promise<TourRect | null> {
  for (const ref of targets.get(id) ?? []) {
    const rect = await measureOne(ref);
    if (rect) return rect;
  }
  return null;
}
