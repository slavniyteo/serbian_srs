import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';
import { LineCounter, isNode, parseDocument, type Document } from 'yaml';
import type { z } from 'zod';
import {
  CourseYamlSchema,
  LessonYamlSchema,
  LexiconYamlSchema,
  RenamesYamlSchema,
  UnitYamlSchema,
} from '../src/content/schema';
import type { CompiledCourse, Lesson, Unit } from '../src/content/types';
import { extractTokens, findUncoveredTokens } from '../src/lib/tokenize';

export interface ContentIssue {
  severity: 'error' | 'warning';
  file: string;
  line?: number;
  col?: number;
  message: string;
}

export interface CompileResult {
  course: CompiledCourse | null;
  issues: ContentIssue[];
  stats: {
    units: number;
    lessons: number;
    words: number;
    sentences: number;
    exercises: number;
  };
}

interface ParsedYaml<T> {
  data: T;
  doc: Document;
  lineCounter: LineCounter;
  relFile: string;
  locAt: (yamlPath: ReadonlyArray<string | number>) => { line?: number; col?: number };
}

const CYRILLIC_CHAR_RE = /[\u0400-\u04FF]/;

function toPosixRel(rootDir: string, absFile: string): string {
  return path.relative(rootDir, absFile).split(path.sep).join('/');
}

function normalizePhraseKey(text: string): string {
  return extractTokens(text)
    .map((t) => t.toLowerCase())
    .join(' ');
}

function loadYamlWithLocations<TSchema extends z.ZodType>(
  rootDir: string,
  absFile: string,
  schema: TSchema,
  issues: ContentIssue[],
): ParsedYaml<z.output<TSchema>> | null {
  const relFile = toPosixRel(rootDir, absFile);
  if (!fs.existsSync(absFile)) {
    issues.push({ severity: 'error', file: relFile, message: 'Файл не найден' });
    return null;
  }

  const raw = fs.readFileSync(absFile, 'utf8');
  const lineCounter = new LineCounter();
  const doc = parseDocument(raw, { lineCounter, prettyErrors: false });

  if (doc.errors.length > 0) {
    for (const err of doc.errors) {
      const pos = lineCounter.linePos(err.pos[0]);
      issues.push({
        severity: 'error',
        file: relFile,
        line: pos.line,
        col: pos.col,
        message: `Синтаксическая ошибка YAML: ${err.message}`,
      });
    }
    return null;
  }

  const locAt = (yamlPath: ReadonlyArray<string | number>): { line?: number; col?: number } => {
    const node = yamlPath.length === 0 ? doc.contents : doc.getIn(yamlPath, true);
    if (isNode(node) && node.range) {
      const pos = lineCounter.linePos(node.range[0]);
      return { line: pos.line, col: pos.col };
    }
    return {};
  };

  const jsValue: unknown = doc.toJS() ?? {};
  const parsed = schema.safeParse(jsValue);
  if (!parsed.success) {
    for (const zIssue of parsed.error.issues) {
      const pathSegments = zIssue.path.filter(
        (seg): seg is string | number => typeof seg === 'string' || typeof seg === 'number',
      );
      const loc = locAt(pathSegments);
      const pathLabel = pathSegments.length > 0 ? ` (${pathSegments.join('.')})` : '';
      issues.push({
        severity: 'error',
        file: relFile,
        ...loc,
        message: `Ошибка схемы${pathLabel}: ${zIssue.message}`,
      });
    }
    return null;
  }

  return { data: parsed.data, doc, lineCounter, relFile, locAt };
}

export function formatIssue(issue: ContentIssue): string {
  const loc =
    issue.line !== undefined
      ? `:${issue.line}${issue.col !== undefined ? `:${issue.col}` : ''}`
      : '';
  const prefix = issue.severity === 'error' ? 'ERROR' : 'WARN';
  return `[${prefix}] ${issue.file}${loc} — ${issue.message}`;
}

export function compileCourse(contentDir: string, rootDir = contentDir): CompileResult {
  const issues: ContentIssue[] = [];
  const stats = { units: 0, lessons: 0, words: 0, sentences: 0, exercises: 0 };

  const courseFile = path.join(contentDir, 'course.yaml');
  const courseParsed = loadYamlWithLocations(rootDir, courseFile, CourseYamlSchema, issues);
  if (!courseParsed) {
    return { course: null, issues, stats };
  }

  let renames: Record<string, string> = {};
  const renamesFile = path.join(contentDir, 'renames.yaml');
  if (fs.existsSync(renamesFile)) {
    const renamesParsed = loadYamlWithLocations(rootDir, renamesFile, RenamesYamlSchema, issues);
    if (renamesParsed) renames = renamesParsed.data;
  }

  // Global ID registry to detect duplicates across the entire course.
  const seenIds = new Map<string, { file: string; line?: number }>();
  const registerId = (id: string, file: string, loc: { line?: number; col?: number }) => {
    const prev = seenIds.get(id);
    if (prev) {
      const prevLoc = prev.line !== undefined ? `:${prev.line}` : '';
      issues.push({
        severity: 'error',
        file,
        ...loc,
        message: `Дублирующийся id «${id}» (уже объявлен в ${prev.file}${prevLoc})`,
      });
    } else {
      seenIds.set(id, { file, line: loc.line });
    }
  };

  const cumulativeKnownForms = new Set<string>();
  const cumulativeGlossary: Record<string, string> = {};
  const cumulativeNames = new Set<string>();

  const compiledUnits: Unit[] = [];

  for (let uIdx = 0; uIdx < courseParsed.data.units.length; uIdx++) {
    const unitSlug = courseParsed.data.units[uIdx]!;
    const unitDir = path.join(contentDir, 'units', unitSlug);
    const unitYamlPath = path.join(unitDir, 'unit.yaml');
    const unitParsed = loadYamlWithLocations(rootDir, unitYamlPath, UnitYamlSchema, issues);
    if (!unitParsed) continue;

    registerId(unitParsed.data.id, unitParsed.relFile, unitParsed.locAt(['id']));

    // Optional unit lexicon.yaml
    const unitLexicon: Record<string, string> = {};
    const lexiconPath = path.join(unitDir, 'lexicon.yaml');
    if (fs.existsSync(lexiconPath)) {
      const lexParsed = loadYamlWithLocations(rootDir, lexiconPath, LexiconYamlSchema, issues);
      if (lexParsed) {
        for (const [rawForm, gloss] of Object.entries(lexParsed.data)) {
          if (CYRILLIC_CHAR_RE.test(rawForm)) {
            issues.push({
              severity: 'error',
              file: lexParsed.relFile,
              ...lexParsed.locAt([rawForm]),
              message: `Ключ лексикона «${rawForm}» содержит кириллицу; канонический сербский хранится латиницей`,
            });
          }
          const key = normalizePhraseKey(rawForm);
          if (key) {
            unitLexicon[key] = gloss;
            cumulativeKnownForms.add(key);
            cumulativeGlossary[key] ??= gloss;
          }
        }
      }
    }

    // Optional guide.md
    let guideHtml = '';
    const guidePath = path.join(unitDir, 'guide.md');
    if (fs.existsSync(guidePath)) {
      const md = fs.readFileSync(guidePath, 'utf8');
      guideHtml = marked.parse(md, { async: false });
    } else {
      issues.push({
        severity: 'warning',
        file: unitParsed.relFile,
        message: `В юните «${unitParsed.data.id}» отсутствует guide.md`,
      });
    }

    const compiledLessons: Lesson[] = [];
    const unitIntroducedWords: Array<{
      phraseKey: string;
      sr: string;
      file: string;
      line?: number;
    }> = [];
    const unitUsedTextChunks: string[] = [];

    for (let lIdx = 0; lIdx < unitParsed.data.lessons.length; lIdx++) {
      const lessonSlug = unitParsed.data.lessons[lIdx]!;
      const lessonPath = path.join(unitDir, `${lessonSlug}.yaml`);
      const lessonParsed = loadYamlWithLocations(rootDir, lessonPath, LessonYamlSchema, issues);
      if (!lessonParsed) continue;

      const lData = lessonParsed.data;
      registerId(lData.id, lessonParsed.relFile, lessonParsed.locAt(['id']));

      if (lData.words.length < 3 || lData.words.length > 10) {
        issues.push({
          severity: 'warning',
          file: lessonParsed.relFile,
          ...lessonParsed.locAt(['words']),
          message: `В уроке «${lData.id}» ${lData.words.length} новых слов (рекомендуется от 3 до 10)`,
        });
      }

      // Register proper names before checking coverage in this lesson.
      for (const name of lData.names) {
        for (const tok of extractTokens(name)) {
          cumulativeNames.add(tok.toLowerCase());
        }
      }

      // Register words of this lesson and check duplicates / script.
      const seenRuInLesson = new Map<string, number>();
      for (let wIdx = 0; wIdx < lData.words.length; wIdx++) {
        const w = lData.words[wIdx]!;
        registerId(w.id, lessonParsed.relFile, lessonParsed.locAt(['words', wIdx, 'id']));

        const srForms = [w.sr, ...(w.alt_sr ?? [])];
        for (const form of srForms) {
          if (CYRILLIC_CHAR_RE.test(form)) {
            issues.push({
              severity: 'error',
              file: lessonParsed.relFile,
              ...lessonParsed.locAt(['words', wIdx, 'sr']),
              message: `Слово «${form}» (${w.id}) содержит кириллицу; храните канонический текст латиницей`,
            });
          }
          const key = normalizePhraseKey(form);
          if (key) {
            cumulativeKnownForms.add(key);
            unitLexicon[key] ??= w.ru;
            cumulativeGlossary[key] ??= w.ru;
          }
        }

        const primaryKey = normalizePhraseKey(w.sr);
        unitIntroducedWords.push({
          phraseKey: primaryKey,
          sr: w.sr,
          file: lessonParsed.relFile,
          line: lessonParsed.locAt(['words', wIdx, 'sr']).line,
        });

        const ruNorm = w.ru.trim().toLowerCase();
        const prevIdx = seenRuInLesson.get(ruNorm);
        if (prevIdx !== undefined) {
          issues.push({
            severity: 'warning',
            file: lessonParsed.relFile,
            ...lessonParsed.locAt(['words', wIdx, 'ru']),
            message: `Повторяющийся основной перевод «${w.ru}» внутри одного урока (создаёт неоднозначность в выборе)`,
          });
        } else {
          seenRuInLesson.set(ruNorm, wIdx);
        }
      }

      // Validate sentences & vocabulary coverage.
      for (let sIdx = 0; sIdx < lData.sentences.length; sIdx++) {
        const s = lData.sentences[sIdx]!;
        registerId(s.id, lessonParsed.relFile, lessonParsed.locAt(['sentences', sIdx, 'id']));

        const allSrVariants = [s.sr, ...(s.alt_sr ?? [])];
        for (const variant of allSrVariants) {
          unitUsedTextChunks.push(normalizePhraseKey(variant));
          if (CYRILLIC_CHAR_RE.test(variant)) {
            issues.push({
              severity: 'error',
              file: lessonParsed.relFile,
              ...lessonParsed.locAt(['sentences', sIdx, 'sr']),
              message: `Предложение «${variant}» (${s.id}) содержит кириллицу; храните канонический текст латиницей`,
            });
          }
          const tokens = extractTokens(variant);
          const uncovered = findUncoveredTokens(tokens, cumulativeKnownForms, cumulativeNames);
          if (uncovered.length > 0) {
            issues.push({
              severity: 'warning',
              file: lessonParsed.relFile,
              ...lessonParsed.locAt(['sentences', sIdx, 'sr']),
              message: `Непокрытая лексика в «${variant}» (${s.id}): ${uncovered.map((t) => `«${t}»`).join(', ')}`,
            });
          }
        }
      }

      // Validate manual exercises.
      for (let eIdx = 0; eIdx < lData.exercises.length; eIdx++) {
        const ex = lData.exercises[eIdx]!;
        registerId(ex.id, lessonParsed.relFile, lessonParsed.locAt(['exercises', eIdx, 'id']));

        const uniqueOpts = new Set(ex.options);
        if (uniqueOpts.size !== ex.options.length) {
          issues.push({
            severity: 'error',
            file: lessonParsed.relFile,
            ...lessonParsed.locAt(['exercises', eIdx, 'options']),
            message: `В упражнении «${ex.id}» повторяются варианты ответа`,
          });
        }

        if (!ex.options.includes(ex.answer)) {
          issues.push({
            severity: 'error',
            file: lessonParsed.relFile,
            ...lessonParsed.locAt(['exercises', eIdx, 'answer']),
            message: `Ответ «${ex.answer}» в упражнении «${ex.id}» отсутствует среди options`,
          });
        }

        if (ex.type === 'fill_blank') {
          const blanks = ex.sr.match(/___/g) ?? [];
          if (blanks.length !== 1) {
            issues.push({
              severity: 'error',
              file: lessonParsed.relFile,
              ...lessonParsed.locAt(['exercises', eIdx, 'sr']),
              message: `Упражнение fill_blank «${ex.id}» должно содержать ровно один пропуск «___» (найдено: ${blanks.length})`,
            });
          } else {
            const filled = ex.sr.replace('___', ex.answer);
            unitUsedTextChunks.push(normalizePhraseKey(filled));
            const uncovered = findUncoveredTokens(
              extractTokens(filled),
              cumulativeKnownForms,
              cumulativeNames,
            );
            if (uncovered.length > 0) {
              issues.push({
                severity: 'warning',
                file: lessonParsed.relFile,
                ...lessonParsed.locAt(['exercises', eIdx, 'sr']),
                message: `Непокрытая лексика в fill_blank «${filled}» (${ex.id}): ${uncovered.map((t) => `«${t}»`).join(', ')}`,
              });
            }
          }
        } else {
          unitUsedTextChunks.push(normalizePhraseKey(ex.prompt));
          unitUsedTextChunks.push(normalizePhraseKey(ex.answer));
        }
      }

      compiledLessons.push({
        id: lData.id,
        unitId: unitParsed.data.id,
        title: lData.title,
        words: lData.words,
        sentences: lData.sentences,
        names: lData.names,
        exercises: lData.exercises,
      });

      stats.lessons += 1;
      stats.words += lData.words.length;
      stats.sentences += lData.sentences.length;
      stats.exercises += lData.exercises.length;
    }

    // Warn if a word introduced in this unit never appears in any sentence or exercise of the unit.
    const joinedUnitUsage = ` ${unitUsedTextChunks.join(' | ')} `;
    for (const intro of unitIntroducedWords) {
      // Strip trailing ellipsis or slash variants conceptually via normalized phraseKey
      if (intro.phraseKey && !joinedUnitUsage.includes(` ${intro.phraseKey} `)) {
        issues.push({
          severity: 'warning',
          file: intro.file,
          line: intro.line,
          message: `Новое слово «${intro.sr}» ни разу не встретилось в предложениях или упражнениях юнита`,
        });
      }
    }

    compiledUnits.push({
      id: unitParsed.data.id,
      slug: unitSlug,
      title: unitParsed.data.title,
      textbookRef: unitParsed.data.textbookRef,
      guideHtml,
      lexicon: unitLexicon,
      lessons: compiledLessons,
    });
    stats.units += 1;
  }

  // Validate renames.yaml targets
  for (const [oldId, newId] of Object.entries(renames)) {
    if (seenIds.has(oldId)) {
      issues.push({
        severity: 'error',
        file: toPosixRel(rootDir, renamesFile),
        message: `renames.yaml: старый id «${oldId}» всё ещё присутствует в курсе`,
      });
    }
    if (!seenIds.has(newId)) {
      issues.push({
        severity: 'error',
        file: toPosixRel(rootDir, renamesFile),
        message: `renames.yaml: целевой id «${newId}» не найден в курсе`,
      });
    }
  }

  const hasErrors = issues.some((i) => i.severity === 'error');
  if (hasErrors) {
    return { course: null, issues, stats };
  }

  return {
    course: {
      id: courseParsed.data.id,
      title: courseParsed.data.title,
      uiLanguage: courseParsed.data.uiLanguage,
      glossary: cumulativeGlossary,
      renames,
      units: compiledUnits,
    },
    issues,
    stats,
  };
}

function runCli(): void {
  const strict = process.argv.includes('--strict');
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const contentDir = path.join(repoRoot, 'content');
  const outFile = path.join(repoRoot, 'src', 'generated', 'course.json');

  const result = compileCourse(contentDir, repoRoot);

  for (const issue of result.issues) {
    const line = formatIssue(issue);
    if (issue.severity === 'error' || strict) console.error(line);
    else console.warn(line);
  }

  const errorCount = result.issues.filter((i) => i.severity === 'error').length;
  const warnCount = result.issues.filter((i) => i.severity === 'warning').length;

  if (!result.course || errorCount > 0 || (strict && warnCount > 0)) {
    console.error(
      `\nСборка контента прервана: ошибок ${errorCount}, предупреждений ${warnCount}${strict ? ' (--strict)' : ''}.`,
    );
    process.exit(1);
  }

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(result.course, null, 2) + '\n', 'utf8');

  console.log(
    `Контент собран: юнитов ${result.stats.units}, уроков ${result.stats.lessons}, ` +
      `слов ${result.stats.words}, предложений ${result.stats.sentences}, ` +
      `ручных упражнений ${result.stats.exercises}` +
      (warnCount > 0 ? ` (предупреждений: ${warnCount})` : ' (без замечаний ✓)'),
  );
}

const isDirectRun =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  runCli();
}
