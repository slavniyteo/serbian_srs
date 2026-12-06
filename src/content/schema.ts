import { z } from 'zod';

const idPattern = /^[a-z0-9][a-z0-9._-]*$/;
const nonEmptyTrimmed = z.string().trim().min(1);

export const PartOfSpeechSchema = z.enum([
  'noun',
  'verb',
  'adj',
  'adv',
  'pron',
  'prep',
  'conj',
  'part',
  'num',
  'phrase',
]);

export const GenderSchema = z.enum(['m', 'f', 'n']);
export const DirectionSchema = z.enum(['sr2ru', 'ru2sr']);

export const WordSchema = z
  .object({
    id: z.string().regex(idPattern, 'Word id must match /^[a-z0-9][a-z0-9._-]*$/'),
    sr: nonEmptyTrimmed,
    ru: nonEmptyTrimmed,
    alt_sr: z.array(nonEmptyTrimmed).optional(),
    alt_ru: z.array(nonEmptyTrimmed).optional(),
    cyr: nonEmptyTrimmed.optional(),
    note: nonEmptyTrimmed.optional(),
    pos: PartOfSpeechSchema.optional(),
    gender: GenderSchema.optional(),
    emoji: nonEmptyTrimmed.optional(),
    distractors: z.array(nonEmptyTrimmed).optional(),
  })
  .strict();

export const SentenceSchema = z
  .object({
    id: z.string().regex(idPattern, 'Sentence id must match /^[a-z0-9][a-z0-9._-]*$/'),
    sr: nonEmptyTrimmed,
    ru: nonEmptyTrimmed,
    alt_sr: z.array(nonEmptyTrimmed).optional(),
    alt_ru: z.array(nonEmptyTrimmed).optional(),
    cyr: nonEmptyTrimmed.optional(),
    note: nonEmptyTrimmed.optional(),
    directions: z.array(DirectionSchema).min(1).optional(),
    distractors: z.array(nonEmptyTrimmed).optional(),
  })
  .strict();

export const FillBlankExerciseSchema = z
  .object({
    id: z.string().regex(idPattern),
    type: z.literal('fill_blank'),
    sr: nonEmptyTrimmed,
    cyr: nonEmptyTrimmed.optional(),
    ru: nonEmptyTrimmed,
    options: z.array(nonEmptyTrimmed).min(2),
    answer: nonEmptyTrimmed,
    explain: nonEmptyTrimmed.optional(),
  })
  .strict();

export const ChooseExerciseSchema = z
  .object({
    id: z.string().regex(idPattern),
    type: z.literal('choose'),
    prompt: nonEmptyTrimmed,
    options: z.array(nonEmptyTrimmed).min(2),
    answer: nonEmptyTrimmed,
    explain: nonEmptyTrimmed.optional(),
  })
  .strict();

export const ManualExerciseSchema = z.discriminatedUnion('type', [
  FillBlankExerciseSchema,
  ChooseExerciseSchema,
]);

export const LessonYamlSchema = z
  .object({
    id: z.string().regex(idPattern),
    title: nonEmptyTrimmed,
    words: z.array(WordSchema).min(1),
    sentences: z.array(SentenceSchema).min(1),
    names: z.array(nonEmptyTrimmed).default([]),
    exercises: z.array(ManualExerciseSchema).default([]),
  })
  .strict();

export const UnitYamlSchema = z
  .object({
    id: z.string().regex(idPattern),
    title: z
      .object({
        sr: nonEmptyTrimmed,
        cyr: nonEmptyTrimmed.optional(),
        ru: nonEmptyTrimmed,
      })
      .strict(),
    textbookRef: z.string().trim().min(1).nullable().default(null),
    lessons: z.array(nonEmptyTrimmed).min(1),
  })
  .strict();

export const CourseYamlSchema = z
  .object({
    id: z.string().regex(idPattern),
    title: nonEmptyTrimmed,
    uiLanguage: z.literal('ru'),
    units: z.array(nonEmptyTrimmed).min(1),
  })
  .strict();

export const LexiconYamlSchema = z.record(nonEmptyTrimmed, nonEmptyTrimmed);
export const RenamesYamlSchema = z.record(z.string().regex(idPattern), z.string().regex(idPattern));
