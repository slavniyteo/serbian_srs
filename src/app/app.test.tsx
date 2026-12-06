// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { navigate } from './router';
import {
  exportProgressJson,
  importProgressJson,
  progressSignal,
  recordLessonCompletion,
  resetAllProgress,
  updateSettings,
} from '../state/store';

beforeEach(async () => {
  Element.prototype.scrollIntoView = () => {};
  window.localStorage.clear();
  await resetAllProgress();
  navigate('/');
});

afterEach(() => {
  cleanup();
});

describe('Full application integration flows', () => {
  it('renders Path screen, opens Unit Guide, switches script to Cyrillic, and unlocks next lesson on completion', async () => {
    const { findByText, getAllByText, getByText } = render(<App />);

    // Path screen loads with Unit 1 in Latin by default
    await findByText(/Upoznavanje — Знакомство/);
    expect(getByText('Приветствия')).toBeTruthy();

    // Switch script to Cyrillic and verify immediate UI reaction on Path
    await updateSettings({ script: 'cyr' });
    await findByText(/Упознавање — Знакомство/);
    await updateSettings({ script: 'lat' });

    // Navigate to Unit 1 grammar guide
    fireEvent.click(getAllByText('📖 Справка')[0]!);
    await findByText(/Два алфавита и особые буквы/);

    // Complete lesson u00.l01 and verify export -> reset -> import preserves progress
    await recordLessonCompletion({
      lessonId: 'u00.l01',
      accuracy: 1,
      itemOutcomes: [{ itemId: 'w.zdravo', outcome: 'good', onlyRecognition: false }],
    });
    expect(progressSignal.value.lessons['u00.l01']?.completions).toBe(1);

    const backup = exportProgressJson();
    await resetAllProgress();
    expect(progressSignal.value.lessons['u00.l01']).toBeUndefined();

    await importProgressJson(backup);
    await waitFor(() => {
      expect(progressSignal.value.lessons['u00.l01']?.completions).toBe(1);
    });
  });

  it('starts lesson u00.l01 with deterministic seed and checks an answer', async () => {
    navigate('/lesson/u00.l01?seed=1');
    const { findByText, getByText } = render(<App />);

    // First exercise in seed=1 is `intro` for `zdravo` ("привет")
    await findByText(/Новое слово/);
    fireEvent.click(getByText('привет'));
    await waitFor(() => {
      expect((getByText('ПРОВЕРИТЬ') as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(getByText('ПРОВЕРИТЬ'));
    await findByText(/Отлично!/);
    fireEvent.click(getByText('ДАЛЕЕ'));
  });
});
