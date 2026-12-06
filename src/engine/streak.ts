import { shiftISODate, toLocalISODate, type ISODate } from '../lib/dates';
import { xpForDate, type XpLedger } from './xp';

export interface StreakInfo {
  current: number;
  best: number;
  activeToday: boolean;
}

/**
 * Computes current and all-time best streak from the daily XP ledger (`04-learning-engine.md`):
 * - Any day with `xp > 0` counts as an active practice day.
 * - If today has 0 XP so far, yesterday's streak is still intact until today ends.
 */
export function computeStreak(xp: XpLedger, today: ISODate = toLocalISODate()): StreakInfo {
  const activeDays = new Set<ISODate>();
  for (const date of Object.keys(xp)) {
    if (xpForDate(xp, date) > 0) activeDays.add(date);
  }

  const activeToday = activeDays.has(today);

  // Current streak walking backwards from today (if active) or yesterday.
  let current = 0;
  let cursor = activeToday ? today : shiftISODate(today, -1);
  while (activeDays.has(cursor)) {
    current += 1;
    cursor = shiftISODate(cursor, -1);
  }

  // All-time best streak across sorted active dates.
  const sorted = [...activeDays].sort();
  let best = 0;
  let run = 0;
  let prev: ISODate | null = null;
  for (const d of sorted) {
    if (prev !== null && shiftISODate(prev, 1) === d) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > best) best = run;
    prev = d;
  }

  return { current, best, activeToday };
}
