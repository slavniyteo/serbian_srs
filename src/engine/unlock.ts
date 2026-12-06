import type { CompiledCourse } from '../content/types';
import type { LessonProgress } from '../state/types';

export type UnlockMap = ReadonlyMap<string, boolean>;

/**
 * Computes which units and lessons are unlocked (`04-learning-engine.md`):
 * - Lesson `0` of unit `0` is always unlocked.
 * - Lesson `k+1` unlocks when lesson `k` has `completions >= 1`.
 * - Unit `n+1` unlocks when every lesson of unit `n` has `completions >= 1`.
 * - Setting `unlockAll = true` unlocks everything (for jumping ahead with the textbook).
 */
export function computeUnlockedLessons(
  course: CompiledCourse,
  lessonsProgress: Readonly<Record<string, LessonProgress>>,
  unlockAll: boolean,
): UnlockMap {
  const map = new Map<string, boolean>();
  let previousCompleted = true;

  for (const unit of course.units) {
    for (const lesson of unit.lessons) {
      const unlocked = unlockAll || previousCompleted;
      map.set(lesson.id, unlocked);
      const done = (lessonsProgress[lesson.id]?.completions ?? 0) >= 1;
      previousCompleted = previousCompleted && done;
    }
  }

  return map;
}

export type ContinueTarget = { kind: 'lesson'; lessonId: string } | { kind: 'review' };

/** Picks the destination for the primary «Продолжить» button on the Path screen. */
export function pickContinueTarget(
  course: CompiledCourse,
  lessonsProgress: Readonly<Record<string, LessonProgress>>,
  unlockAll: boolean,
): ContinueTarget {
  const unlocked = computeUnlockedLessons(course, lessonsProgress, unlockAll);
  for (const unit of course.units) {
    for (const lesson of unit.lessons) {
      if (unlocked.get(lesson.id) && (lessonsProgress[lesson.id]?.completions ?? 0) === 0) {
        return { kind: 'lesson', lessonId: lesson.id };
      }
    }
  }
  return { kind: 'review' };
}
