import type { ScriptMode } from '../../content/types';
import type { WordBankExercise } from '../../engine/types';
import { formatSerbian } from '../../lib/translit';
import { TappableText } from '../components/TappableText';

interface WordBankViewProps {
  exercise: WordBankExercise;
  /** Indices into `exercise.tiles` in the order the learner tapped them. */
  pickedIndices: readonly number[];
  disabled: boolean;
  script: ScriptMode;
  onPickBankIndex: (idx: number) => void;
  onRemovePickedAt: (posInPicked: number) => void;
}

export function WordBankView({
  exercise,
  pickedIndices,
  disabled,
  script,
  onPickBankIndex,
  onRemovePickedAt,
}: WordBankViewProps) {
  const pickedSet = new Set(pickedIndices);
  const renderTileText = (raw: string) =>
    exercise.tilesLang === 'sr' ? formatSerbian(raw, script) : raw;

  return (
    <div class="exercise-body">
      <p class="exercise-instruction">Соберите перевод предложения</p>
      <div class="prompt-bubble">
        <TappableText
          text={exercise.prompt}
          lang={exercise.promptLang}
          script={script}
          cyrOverride={exercise.promptCyr}
        />
      </div>

      <div class="answer-lines" aria-label="Собранный ответ">
        {pickedIndices.length === 0 ? (
          <span class="answer-placeholder">Нажимайте на слова ниже…</span>
        ) : (
          pickedIndices.map((bankIdx, pos) => (
            <button
              key={`${bankIdx}-${pos}`}
              type="button"
              disabled={disabled}
              class="word-tile"
              onClick={() => onRemovePickedAt(pos)}
            >
              {renderTileText(exercise.tiles[bankIdx] ?? '')}
            </button>
          ))
        )}
      </div>

      <div class="word-bank" aria-label="Банк слов">
        {exercise.tiles.map((tile, idx) => {
          const used = pickedSet.has(idx);
          return (
            <button
              key={`${tile}-${idx}`}
              type="button"
              disabled={disabled || used}
              class={`word-tile ${used ? 'word-tile-ghost' : ''}`}
              aria-hidden={used}
              onClick={() => onPickBankIndex(idx)}
            >
              <span style={{ visibility: used ? 'hidden' : 'visible' }}>
                {renderTileText(tile)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
