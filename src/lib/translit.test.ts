import { describe, expect, it } from 'vitest';
import { formatSerbian, toCyrillic, toLatin } from './translit';

describe('Serbian transliteration', () => {
  it('converts all 30 Serbian letters in both cases', () => {
    const lat =
      'a b v g d đ e ž z i j k l lj m n nj o p r s t ć u f h c č dž š ' +
      'A B V G D Đ E Ž Z I J K L Lj M N Nj O P R S T Ć U F H C Č Dž Š';
    const cyr =
      'а б в г д ђ е ж з и ј к л љ м н њ о п р с т ћ у ф х ц ч џ ш ' +
      'А Б В Г Д Ђ Е Ж З И Ј К Л Љ М Н Њ О П Р С Т Ћ У Ф Х Ц Ч Џ Ш';

    expect(toCyrillic(lat)).toBe(cyr);
    expect(toLatin(cyr)).toBe(lat);
  });

  it('handles digraph casing in title-case and ALL-CAPS words', () => {
    expect(toCyrillic('Ljubav, Njegoš i Džep')).toBe('Љубав, Његош и Џеп');
    expect(toCyrillic('LJUBAV, NJEGOŠ I DŽEP')).toBe('ЉУБАВ, ЊЕГОШ И ЏЕП');

    expect(toLatin('Љубав, Његош и Џеп')).toBe('Ljubav, Njegoš i Džep');
    expect(toLatin('ЉУБАВ, ЊЕГОШ И ЏЕП')).toBe('LJUBAV, NJEGOŠ I DŽEP');
    expect(toLatin('КОЊ')).toBe('KONJ');
    expect(toLatin('Коњ')).toBe('Konj');
  });

  it('splits non-digraph morpheme boundaries and respects explicit cyr override', () => {
    expect(toCyrillic('injekcija')).toBe('инјекција');
    expect(toCyrillic('Injekcija')).toBe('Инјекција');
    expect(toCyrillic('nadživeti')).toBe('надживети');
    expect(toCyrillic('podžanr')).toBe('поджанр');
    expect(toCyrillic('custom', 'посебно')).toBe('посебно');
  });

  it('preserves punctuation, numbers, and non-Serbian symbols', () => {
    const sample = 'Zdravo, Ana! Kako se zoveš? — Dobro veče (100%).';
    const cyr = toCyrillic(sample);
    expect(cyr).toBe('Здраво, Ана! Како се зовеш? — Добро вече (100%).');
    expect(toLatin(cyr)).toBe(sample);
  });

  it('formatSerbian switches by script mode', () => {
    expect(formatSerbian('doviđenja', 'lat')).toBe('doviđenja');
    expect(formatSerbian('doviđenja', 'cyr')).toBe('довиђења');
  });
});
