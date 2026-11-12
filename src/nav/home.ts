/** Use two real observations from today, never yesterday's value or a fabricated zero. Includes deposits/withdrawals. */
export function todayChange(
  points: readonly { at: number; totalUsd: number }[] | undefined,
  now: Date,
): number | null {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const today = points
    ?.filter((p) => p.at >= start.getTime() && p.at <= now.getTime() && Number.isFinite(p.totalUsd))
    .sort((a, b) => a.at - b.at);
  return today && today.length >= 2 ? today[today.length - 1]!.totalUsd - today[0]!.totalUsd : null;
}
