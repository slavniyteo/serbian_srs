import type { ScriptMode } from '../../content/types';
import type { ChooseExerciseInstance, IntroExercise } from '../../engine/types';
import { formatSerbian } from '../../lib/translit';
import { TappableText } from '../components/TappableText';

interface ChooseViewProps {
  exercise: IntroExercise | ChooseExerciseInstance;
  selected: string | null;
  disabled: boolean;
  script: ScriptMode;
  onSelect: (option: string) => void;
}

export function ChooseView({ exercise, selected, disabled, script, onSelect }: ChooseViewProps) {
  if (exercise.kind === 'intro') {
    const w = exercise.word;
    return (
      <div class="exercise-body">
        <div class="exercise-badge">✨ Новое слово</div>
        <div class="intro-card">
          {w.emoji && (
            <div class="intro-emoji" aria-hidden="true">
              {w.emoji}
            </div>
          )}
          <div class="intro-word">
            <TappableText text={w.sr} lang="sr" script={script} cyrOverride={w.cyr} />
          </div>
          {w.note && <div class="intro-note">{w.note}</div>}
        </div>
        <p class="exercise-instruction">Выберите правильный перевод</p>
        <div class="option-list">
          {exercise.options.map((opt) => (
            <button
              key={opt}
              type="button"
              disabled={disabled}
              class={`tile-option ${selected === opt ? 'tile-selected' : ''}`}
              onClick={() => onSelect(opt)}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>
    );
  }

  const instruction =
    exercise.direction === 'manual'
      ? 'Выберите правильный ответ'
      : exercise.direction === 'sr2ru'
        ? 'Выберите перевод на русский'
        : 'Выберите перевод на сербский';

  return (
    <div class="exercise-body">
      <p class="exercise-instruction">{instruction}</p>
      <div class="prompt-bubble">
        <TappableText
          text={exercise.prompt}
          lang={exercise.promptLang}
          script={script}
          cyrOverride={exercise.promptCyr}
        />
      </div>
      <div class="option-list">
        {exercise.options.map((opt) => {
          const label = exercise.optionsLang === 'sr' ? formatSerbian(opt, script) : opt;
          return (
            <button
              key={opt}
              type="button"
              disabled={disabled}
              class={`tile-option ${selected === opt ? 'tile-selected' : ''}`}
              onClick={() => onSelect(opt)}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
