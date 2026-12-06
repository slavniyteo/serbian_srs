import { useEffect, useState } from 'preact/hooks';
import type { ScriptMode } from '../../content/types';
import type { MatchPairsExercise } from '../../engine/types';
import { formatSerbian } from '../../lib/translit';

interface MatchPairsViewProps {
  exercise: MatchPairsExercise;
  disabled: boolean;
  script: ScriptMode;
  onMismatch: () => void;
  onAllMatched: (hadMistake: boolean) => void;
}

export function MatchPairsView({
  exercise,
  disabled,
  script,
  onMismatch,
  onAllMatched,
}: MatchPairsViewProps) {
  const [matchedPairIds, setMatchedPairIds] = useState<ReadonlySet<number>>(new Set());
  const [selLeft, setSelLeft] = useState<number | null>(null);
  const [selRight, setSelRight] = useState<number | null>(null);
  const [flashWrong, setFlashWrong] = useState<{ left: number; right: number } | null>(null);
  const [hadMistake, setHadMistake] = useState(false);

  useEffect(() => {
    setMatchedPairIds(new Set());
    setSelLeft(null);
    setSelRight(null);
    setFlashWrong(null);
    setHadMistake(false);
  }, [exercise]);

  const tryMatch = (leftPairIdx: number | null, rightPairIdx: number | null) => {
    if (leftPairIdx === null || rightPairIdx === null) return;
    if (leftPairIdx === rightPairIdx) {
      const next = new Set(matchedPairIds);
      next.add(leftPairIdx);
      setMatchedPairIds(next);
      setSelLeft(null);
      setSelRight(null);
      if (next.size === exercise.pairs.length) {
        onAllMatched(hadMistake);
      }
    } else {
      setHadMistake(true);
      setFlashWrong({ left: leftPairIdx, right: rightPairIdx });
      setSelLeft(null);
      setSelRight(null);
      onMismatch();
      setTimeout(() => setFlashWrong(null), 380);
    }
  };

  return (
    <div class="exercise-body">
      <p class="exercise-instruction">Сопоставьте пары слов</p>
      <div class="pairs-grid">
        <div class="pairs-col">
          {exercise.leftOrder.map((pairIdx) => {
            const p = exercise.pairs[pairIdx]!;
            const solved = matchedPairIds.has(pairIdx);
            const active = selLeft === pairIdx;
            const wrong = flashWrong?.left === pairIdx;
            return (
              <button
                key={`l-${pairIdx}`}
                type="button"
                disabled={disabled || solved}
                class={`tile-option pair-tile ${solved ? 'pair-solved' : ''} ${active ? 'tile-selected' : ''} ${wrong ? 'pair-wrong' : ''}`}
                onClick={() => {
                  const nextLeft = active ? null : pairIdx;
                  setSelLeft(nextLeft);
                  tryMatch(nextLeft, selRight);
                }}
              >
                {formatSerbian(p.sr, script, p.cyr)}
              </button>
            );
          })}
        </div>

        <div class="pairs-col">
          {exercise.rightOrder.map((pairIdx) => {
            const p = exercise.pairs[pairIdx]!;
            const solved = matchedPairIds.has(pairIdx);
            const active = selRight === pairIdx;
            const wrong = flashWrong?.right === pairIdx;
            return (
              <button
                key={`r-${pairIdx}`}
                type="button"
                disabled={disabled || solved}
                class={`tile-option pair-tile ${solved ? 'pair-solved' : ''} ${active ? 'tile-selected' : ''} ${wrong ? 'pair-wrong' : ''}`}
                onClick={() => {
                  const nextRight = active ? null : pairIdx;
                  setSelRight(nextRight);
                  tryMatch(selLeft, nextRight);
                }}
              >
                {p.ru}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
