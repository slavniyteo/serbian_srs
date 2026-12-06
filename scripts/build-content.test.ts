import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { compileCourse, formatIssue } from './build-content';

const tmpDirs: string[] = [];

function makeFixture(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'srpski-content-'));
  tmpDirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    const d = tmpDirs.pop()!;
    fs.rmSync(d, { recursive: true, force: true });
  }
});

const BASE_COURSE = `
id: srpski
title: Srpski
uiLanguage: ru
units:
  - 00-test
`;

const BASE_UNIT = `
id: u00
title:
  sr: Test
  ru: Тест
textbookRef: null
lessons:
  - l01
`;

describe('build-content validator', () => {
  it('compiles a valid minimal unit with zero warnings', () => {
    const dir = makeFixture({
      'course.yaml': BASE_COURSE,
      'units/00-test/unit.yaml': BASE_UNIT,
      'units/00-test/guide.md': '# Привет\nКраткая справка.',
      'units/00-test/lexicon.yaml': 'dobro: хорошо\n',
      'units/00-test/l01.yaml': `id: u00.l01
title: Первый
words:
  - id: w.zdravo
    sr: zdravo
    ru: привет
  - id: w.hvala
    sr: hvala
    ru: спасибо
  - id: w.molim
    sr: molim
    ru: пожалуйста
sentences:
  - id: s.01
    sr: Zdravo, Marko! Hvala!
    ru: Привет, Марко! Спасибо!
  - id: s.02
    sr: Molim, dobro!
    ru: Пожалуйста, хорошо!
names: [Marko]
exercises:
  - id: x.01
    type: fill_blank
    sr: Zdravo, ___!
    ru: Привет, Марко!
    options: [Marko, hvala]
    answer: Marko
`,
    });

    const res = compileCourse(dir);
    expect(res.issues).toEqual([]);
    expect(res.course?.units).toHaveLength(1);
    expect(res.stats).toEqual({ units: 1, lessons: 1, words: 3, sentences: 2, exercises: 1 });
  });

  it('reports file path and exact line number for uncovered words, duplicate IDs, and broken fill_blank', () => {
    const dir = makeFixture({
      'course.yaml': BASE_COURSE,
      'units/00-test/unit.yaml': BASE_UNIT,
      'units/00-test/guide.md': '# Справка',
      'units/00-test/l01.yaml': `id: u00.l01
title: Сломанный
words:
  - id: w.dup
    sr: zdravo
    ru: привет
  - id: w.dup
    sr: hvala
    ru: спасибо
  - id: w.molim
    sr: molim
    ru: пожалуйста
sentences:
  - id: s.01
    sr: Zdravo nepoznato!
    ru: Привет неизвестное!
exercises:
  - id: x.01
    type: fill_blank
    sr: Bez propuska
    ru: Без пропуска
    options: [a, b]
    answer: c
`,
    });

    const res = compileCourse(dir);
    expect(res.course).toBeNull();
    const formatted = res.issues.map(formatIssue);

    // Duplicate ID at line 7
    expect(
      formatted.some((m) => m.includes('units/00-test/l01.yaml:7:') && m.includes('w.dup')),
    ).toBe(true);
    // Uncovered word "nepoznato" at line 15
    expect(
      formatted.some((m) => m.includes('units/00-test/l01.yaml:15:') && m.includes('nepoznato')),
    ).toBe(true);
    // Missing answer in options at line 23
    expect(formatted.some((m) => m.includes('units/00-test/l01.yaml:23:'))).toBe(true);
    // Missing ___ placeholder at line 20
    expect(formatted.some((m) => m.includes('units/00-test/l01.yaml:20:'))).toBe(true);
  });
});
