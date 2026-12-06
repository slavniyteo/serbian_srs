import type { WordItem } from '../content/types';

export interface BaseExercise {
  /** Unique instance ID inside the lesson session. */
  id: string;
  /** Underlying `WordItem` / `SentenceItem` IDs graded in SRS when this exercise is answered. */
  itemIds: string[];
  note?: string;
  explain?: string;
}

export interface IntroExercise extends BaseExercise {
  kind: 'intro';
  word: WordItem;
  options: string[];
  answer: string;
}

export interface ChooseExerciseInstance extends BaseExercise {
  kind: 'choose';
  direction: 'sr2ru' | 'ru2sr' | 'manual';
  prompt: string;
  promptLang: 'sr' | 'ru';
  promptCyr?: string;
  options: string[];
  optionsLang: 'sr' | 'ru';
  answer: string;
}

export interface WordBankExercise extends BaseExercise {
  kind: 'word_bank';
  direction: 'sr2ru' | 'ru2sr';
  prompt: string;
  promptLang: 'sr' | 'ru';
  promptCyr?: string;
  tilesLang: 'sr' | 'ru';
  /** Shuffled bank tiles (canonical Latin for Serbian, Russian for `sr2ru`). */
  tiles: string[];
  acceptedAnswers: string[];
  canonicalAnswer: string;
}

export interface MatchPairEntry {
  itemId: string;
  sr: string;
  cyr?: string;
  ru: string;
}

export interface MatchPairsExercise extends BaseExercise {
  kind: 'match_pairs';
  pairs: MatchPairEntry[];
  /** Indices into `pairs` for the left (Serbian) column. */
  leftOrder: number[];
  /** Indices into `pairs` for the right (Russian) column. */
  rightOrder: number[];
}

export interface TypeInExercise extends BaseExercise {
  kind: 'type_in';
  direction: 'ru2sr' | 'sr2ru';
  prompt: string;
  promptLang: 'sr' | 'ru';
  promptCyr?: string;
  answerLang: 'sr' | 'ru';
  acceptedAnswers: string[];
  canonicalAnswer: string;
}

export interface FillBlankExerciseInstance extends BaseExercise {
  kind: 'fill_blank';
  srBefore: string;
  srAfter: string;
  ru: string;
  options: string[];
  answer: string;
  canonicalFilled: string;
}

export type Exercise =
  | IntroExercise
  | ChooseExerciseInstance
  | WordBankExercise
  | MatchPairsExercise
  | TypeInExercise
  | FillBlankExerciseInstance;

export type AnswerVerdict = 'exact' | 'diacritic' | 'typo' | 'wrong';

export interface CheckResult {
  correct: boolean;
  verdict: AnswerVerdict;
  canonicalAnswer: string;
  notice?: string;
}
