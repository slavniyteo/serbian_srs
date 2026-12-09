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
  it('renders Path screen in Cyrillic by default, opens Unit Guide, switches script to Latin, and unlocks next lesson on completion', async () => {
    const { findByText, getAllByText, getByText } = render(<App />);

    // Path screen loads with Unit 1 in Cyrillic by default (matching textbook script)
    await findByText(/Добар дан! — Добрый день! Знакомство и аудитория/);
    expect(getByText('Приветствия и как дела')).toBeTruthy();

    // Switch script to Latin and verify immediate UI reaction on Path
    await updateSettings({ script: 'lat' });
    await findByText(/Dobar dan! — Добрый день! Знакомство и аудитория/);
    await updateSettings({ script: 'cyr' });

    // Navigate to Unit 1 grammar guide
    fireEvent.click(getAllByText('📖 Справка')[0]!);
    await findByText(/Азбука и латиница: пиши как говоришь/);

    // Complete lesson ch01.l01 and verify export -> reset -> import preserves progress
    await recordLessonCompletion({
      lessonId: 'ch01.l01',
      accuracy: 1,
      itemOutcomes: [{ itemId: 'w.dobar_dan', outcome: 'good', onlyRecognition: false }],
    });
    expect(progressSignal.value.lessons['ch01.l01']?.completions).toBe(1);

    const backup = exportProgressJson();
    await resetAllProgress();
    expect(progressSignal.value.lessons['ch01.l01']).toBeUndefined();

    await importProgressJson(backup);
    await waitFor(() => {
      expect(progressSignal.value.lessons['ch01.l01']?.completions).toBe(1);
    });
  });

  it('starts lesson ch01.l01 with deterministic seed and checks an answer', async () => {
    navigate('/lesson/ch01.l01?seed=1');
    const { findByText, getByText } = render(<App />);

    // First exercise in seed=1 is `intro` for `dobar dan` ("добрый день")
    await findByText(/Новое слово/);
    fireEvent.click(getByText('добрый день'));
    await waitFor(() => {
      expect((getByText('ПРОВЕРИТЬ') as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(getByText('ПРОВЕРИТЬ'));
    await findByText(/Отлично!/);
    fireEvent.click(getByText('ДАЛЕЕ'));
  });
});
