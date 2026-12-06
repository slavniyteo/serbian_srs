import type { ScriptMode } from '../../content/types';
import type { FillBlankExerciseInstance } from '../../engine/types';
import { formatSerbian } from '../../lib/translit';
import { TappableText } from '../components/TappableText';

interface FillBlankViewProps {
  exercise: FillBlankExerciseInstance;
  selected: string | null;
  disabled: boolean;
  script: ScriptMode;
  onSelect: (option: string) => void;
}

export function FillBlankView({
  exercise,
  selected,
  disabled,
  script,
  onSelect,
}: FillBlankViewProps) {
  return (
    <div class="exercise-body">
      <p class="exercise-instruction">Заполните пропуск</p>
      <div class="prompt-bubble">
        <div class="blank-sentence">
          <TappableText text={exercise.srBefore} lang="sr" script={script} />
          <span class={`blank-slot ${selected ? 'blank-slot-filled' : ''}`}>
            {selected ? formatSerbian(selected, script) : '___'}
          </span>
          <TappableText text={exercise.srAfter} lang="sr" script={script} />
        </div>
        <div class="blank-translation">{exercise.ru}</div>
      </div>

      <div class="option-list">
        {exercise.options.map((opt) => (
          <button
            key={opt}
            type="button"
            disabled={disabled}
            class={`tile-option ${selected === opt ? 'tile-selected' : ''}`}
            onClick={() => onSelect(opt)}
          >
            {formatSerbian(opt, script)}
          </button>
        ))}
      </div>
    </div>
  );
}
