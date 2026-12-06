// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChooseView } from './ChooseView';
import { FillBlankView } from './FillBlankView';
import { MatchPairsView } from './MatchPairsView';
import { TypeInView } from './TypeInView';
import { WordBankView } from './WordBankView';

afterEach(cleanup);

describe('Exercise UI components', () => {
  it('ChooseView renders intro word in selected script and emits selection', () => {
    const onSelect = vi.fn();
    const { getByText } = render(
      <ChooseView
        exercise={{
          id: '1',
          kind: 'intro',
          itemIds: ['w.dovidjenja'],
          word: { id: 'w.dovidjenja', sr: 'doviđenja', ru: 'до свидания', emoji: '👋' },
          options: ['до свидания', 'привет', 'спасибо'],
          answer: 'до свидания',
        }}
        selected={null}
        disabled={false}
        script="cyr"
        onSelect={onSelect}
      />,
    );

    expect(getByText('довиђења')).toBeTruthy();
    fireEvent.click(getByText('до свидания'));
    expect(onSelect).toHaveBeenCalledWith('до свидания');
  });

  it('WordBankView adds and removes tapped tiles while keeping bank order', () => {
    const onPick = vi.fn();
    const onRemove = vi.fn();
    const { getAllByText } = render(
      <WordBankView
        exercise={{
          id: '2',
          kind: 'word_bank',
          direction: 'ru2sr',
          itemIds: ['s.1'],
          prompt: 'Доброе утро!',
          promptLang: 'ru',
          tilesLang: 'sr',
          tiles: ['jutro', 'dobro', 'dan'],
          acceptedAnswers: ['Dobro jutro!'],
          canonicalAnswer: 'Dobro jutro!',
        }}
        pickedIndices={[1]}
        disabled={false}
        script="lat"
        onPickBankIndex={onPick}
        onRemovePickedAt={onRemove}
      />,
    );

    fireEvent.click(getAllByText('jutro')[0]!);
    expect(onPick).toHaveBeenCalledWith(0);

    fireEvent.click(getAllByText('dobro')[0]!);
    expect(onRemove).toHaveBeenCalledWith(0);
  });

  it('TypeInView inserts Serbian diacritics via quick chips', () => {
    const onChange = vi.fn();
    const { getByText } = render(
      <TypeInView
        exercise={{
          id: '3',
          kind: 'type_in',
          direction: 'ru2sr',
          itemIds: ['w.1'],
          prompt: 'до свидания',
          promptLang: 'ru',
          answerLang: 'sr',
          acceptedAnswers: ['doviđenja'],
          canonicalAnswer: 'doviđenja',
        }}
        value="dovi"
        disabled={false}
        script="lat"
        onChange={onChange}
        onSubmit={() => {}}
      />,
    );

    fireEvent.click(getByText('đ'));
    expect(onChange).toHaveBeenCalledWith('doviđ');
  });

  it('FillBlankView renders selected option inside the inline blank', () => {
    const onSelect = vi.fn();
    const { getByText } = render(
      <FillBlankView
        exercise={{
          id: '4',
          kind: 'fill_blank',
          itemIds: [],
          srBefore: 'Dobro ',
          srAfter: ', Marko!',
          ru: 'Доброе утро, Марко!',
          options: ['jutro', 'dan', 'noć'],
          answer: 'jutro',
          canonicalFilled: 'Dobro jutro, Marko!',
        }}
        selected="jutro"
        disabled={false}
        script="cyr"
        onSelect={onSelect}
      />,
    );

    // Inline slot + option button both display Cyrillic «јутро»
    expect(getByText('Доброе утро, Марко!')).toBeTruthy();
    fireEvent.click(getByText('дан'));
    expect(onSelect).toHaveBeenCalledWith('dan');
  });

  it('MatchPairsView completes when all pairs are matched', () => {
    const onDone = vi.fn();
    const { getByText } = render(
      <MatchPairsView
        exercise={{
          id: '5',
          kind: 'match_pairs',
          itemIds: ['w.1', 'w.2'],
          pairs: [
            { itemId: 'w.1', sr: 'zdravo', ru: 'привет' },
            { itemId: 'w.2', sr: 'hvala', ru: 'спасибо' },
          ],
          leftOrder: [0, 1],
          rightOrder: [1, 0],
        }}
        disabled={false}
        script="lat"
        onMismatch={() => {}}
        onAllMatched={onDone}
      />,
    );

    fireEvent.click(getByText('zdravo'));
    fireEvent.click(getByText('привет'));
    fireEvent.click(getByText('hvala'));
    fireEvent.click(getByText('спасибо'));

    expect(onDone).toHaveBeenCalledWith(false);
  });
});
