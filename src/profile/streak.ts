/**
 * A day streak from real activity (2026-11-19): the run of consecutive UTC days, ending today or yesterday, on which
 * the person did something the app recorded (a trade that landed, a call posted). Yesterday still counts so a streak
 * does not read as broken in the morning before the day's first trade. Nothing is stored; it is counted from the dates.
 */
const day = (t: number) => Math.floor(t / 86_400_000);

export function dayStreak(dates: readonly (string | number | Date)[], now: number = Date.now()): number {
  const days = new Set<number>();
  for (const d of dates) {
    const t = typeof d === 'number' ? d : new Date(d).getTime();
    if (Number.isFinite(t)) days.add(day(t));
  }
  const today = day(now);
  let cursor = days.has(today) ? today : days.has(today - 1) ? today - 1 : null;
  if (cursor === null) return 0;
  let n = 0;
  while (days.has(cursor)) {
    n += 1;
    cursor -= 1;
  }
  return n;
}
