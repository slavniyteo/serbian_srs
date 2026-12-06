import { useState } from 'preact/hooks';
import type { ScriptMode } from '../../content/types';
import type { CheckResult } from '../../engine/types';
import { formatSerbian } from '../../lib/translit';

interface FeedbackSheetProps {
  result: CheckResult;
  answerLang: 'sr' | 'ru';
  script: ScriptMode;
  noteOrExplain?: string;
  onNext: () => void;
  onReportMyAnswer?: () => Promise<void> | void;
}

export function FeedbackSheet({
  result,
  answerLang,
  script,
  noteOrExplain,
  onNext,
  onReportMyAnswer,
}: FeedbackSheetProps) {
  const [reported, setReported] = useState(false);

  const formattedCanonical =
    answerLang === 'sr' ? formatSerbian(result.canonicalAnswer, script) : result.canonicalAnswer;

  const formattedNotice =
    result.notice && answerLang === 'sr'
      ? result.notice.replace(result.canonicalAnswer, formattedCanonical)
      : result.notice;

  return (
    <div
      class={`feedback-sheet ${result.correct ? 'feedback-ok' : 'feedback-err'}`}
      role="status"
      aria-live="polite"
    >
      <div class="feedback-inner">
        <div class="feedback-header">
          <span class="feedback-title">
            {result.correct ? '✅ Отлично!' : '❌ Правильный ответ:'}
          </span>
          {!result.correct && onReportMyAnswer && (
            <button
              type="button"
              class="report-link"
              disabled={reported}
              onClick={() => {
                setReported(true);
                void onReportMyAnswer();
              }}
            >
              {reported ? '✓ Отмечено' : 'Мой ответ верный ⚑'}
            </button>
          )}
        </div>

        {!result.correct && <div class="feedback-answer">{formattedCanonical}</div>}
        {formattedNotice && <div class="feedback-notice">✏️ {formattedNotice}</div>}
        {noteOrExplain && <div class="feedback-note">💡 {noteOrExplain}</div>}

        <button
          type="button"
          class={`btn btn-full ${result.correct ? 'btn-success' : 'btn-danger'}`}
          onClick={onNext}
        >
          ДАЛЕЕ
        </button>
      </div>
    </div>
  );
}
