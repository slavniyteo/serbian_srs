import type { ISODate } from '../lib/dates';

export type XpLedger = Record<ISODate, Record<string, number>>;

/** Lesson XP per `04-learning-engine.md`: 10 base + 5 bonus for 100% first-try accuracy. */
export function calculateLessonXp(accuracy: number): number {
  return accuracy >= 0.9999 ? 15 : 10;
}

export const REVIEW_SESSION_XP = 10;

/** Total XP earned on a single local calendar date across all synced devices. */
export function xpForDate(xp: XpLedger, date: ISODate): number {
  const byDevice = xp[date];
  if (!byDevice) return 0;
  let sum = 0;
  for (const v of Object.values(byDevice)) sum += v;
  return sum;
}

/** Lifetime XP across all dates and devices. */
export function totalXp(xp: XpLedger): number {
  let sum = 0;
  for (const date of Object.keys(xp)) sum += xpForDate(xp, date);
  return sum;
}
