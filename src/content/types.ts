/**
 * Pure TypeScript types for compiled course content (`src/generated/course.json`).
 * Kept free of runtime validation libraries so `zod` never enters the browser bundle.
 */

export type ScriptMode = 'lat' | 'cyr';
export type Direction = 'sr2ru' | 'ru2sr';
export type PartOfSpeech =
  'noun' | 'verb' | 'adj' | 'adv' | 'pron' | 'prep' | 'conj' | 'part' | 'num' | 'phrase';
export type Gender = 'm' | 'f' | 'n';

export interface WordItem {
  id: string;
  sr: string;
  ru: string;
  alt_sr?: string[];
  alt_ru?: string[];
  /** Explicit Cyrillic override when automatic transliteration would be wrong (e.g. injekcija). */
  cyr?: string;
  note?: string;
  pos?: PartOfSpeech;
  gender?: Gender;
  emoji?: string;
  distractors?: string[];
}

export interface SentenceItem {
  id: string;
  sr: string;
  ru: string;
  alt_sr?: string[];
  alt_ru?: string[];
  cyr?: string;
  note?: string;
  directions?: Direction[];
  distractors?: string[];
}

export interface FillBlankExercise {
  id: string;
  type: 'fill_blank';
  /** Serbian sentence containing exactly one `___` placeholder. */
  sr: string;
  cyr?: string;
  ru: string;
  options: string[];
  answer: string;
  explain?: string;
}

export interface ChooseExercise {
  id: string;
  type: 'choose';
  prompt: string;
  options: string[];
  answer: string;
  explain?: string;
}

export type ManualExercise = FillBlankExercise | ChooseExercise;

export interface Lesson {
  id: string;
  unitId: string;
  title: string;
  words: WordItem[];
  sentences: SentenceItem[];
  /** Proper names used in the lesson: exempt from lexicon coverage and kept capitalized on tiles. */
  names: string[];
  exercises: ManualExercise[];
}

export interface UnitTitle {
  sr: string;
  cyr?: string;
  ru: string;
}

export interface Unit {
  id: string;
  slug: string;
  title: UnitTitle;
  textbookRef: string | null;
  /** Pre-rendered HTML from `guide.md`, plus raw markdown for script-aware rendering if needed. */
  guideHtml: string;
  /** Lowercased Latin surface form (single word or space-joined phrase) -> Russian gloss. */
  lexicon: Record<string, string>;
  lessons: Lesson[];
}

export interface CompiledCourse {
  id: string;
  title: string;
  uiLanguage: 'ru';
  /** Cumulative lowercased Latin surface form -> Russian gloss across the whole course. */
  glossary: Record<string, string>;
  /** Rename map `oldItemId -> newItemId` for SRS card migration. */
  renames: Record<string, string>;
  units: Unit[];
}
