import rawCourse from '../generated/course.json';
import type { CompiledCourse, Lesson, SentenceItem, Unit, WordItem } from './types';

export const course = rawCourse as unknown as CompiledCourse;

export interface CourseIndex {
  unitsById: ReadonlyMap<string, Unit>;
  lessonsById: ReadonlyMap<string, Lesson>;
  wordsById: ReadonlyMap<string, WordItem>;
  sentencesById: ReadonlyMap<string, SentenceItem>;
}

function buildIndex(c: CompiledCourse): CourseIndex {
  const unitsById = new Map<string, Unit>();
  const lessonsById = new Map<string, Lesson>();
  const wordsById = new Map<string, WordItem>();
  const sentencesById = new Map<string, SentenceItem>();

  for (const unit of c.units) {
    unitsById.set(unit.id, unit);
    for (const lesson of unit.lessons) {
      lessonsById.set(lesson.id, lesson);
      for (const w of lesson.words) wordsById.set(w.id, w);
      for (const s of lesson.sentences) sentencesById.set(s.id, s);
    }
  }

  return { unitsById, lessonsById, wordsById, sentencesById };
}

export const courseIndex: CourseIndex = buildIndex(course);
