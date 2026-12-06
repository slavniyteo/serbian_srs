import { useRef } from 'preact/hooks';
import type { ScriptMode } from '../../content/types';
import type { TypeInExercise } from '../../engine/types';
import { TappableText } from '../components/TappableText';

interface TypeInViewProps {
  exercise: TypeInExercise;
  value: string;
  disabled: boolean;
  script: ScriptMode;
  onChange: (next: string) => void;
  onSubmit: () => void;
}

const LATIN_DIACRITICS = ['č', 'ć', 'š', 'ž', 'đ'] as const;
const CYRILLIC_SPECIALS = ['ћ', 'ђ', 'љ', 'њ', 'џ'] as const;

export function TypeInView({
  exercise,
  value,
  disabled,
  script,
  onChange,
  onSubmit,
}: TypeInViewProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const specialChars =
    exercise.answerLang === 'sr' ? (script === 'cyr' ? CYRILLIC_SPECIALS : LATIN_DIACRITICS) : [];

  const insertChar = (ch: string) => {
    const el = inputRef.current;
    if (!el) {
      onChange(value + ch);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const next = value.slice(0, start) + ch + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + ch.length, start + ch.length);
    });
  };

  return (
    <div class="exercise-body">
      <p class="exercise-instruction">
        {exercise.answerLang === 'sr' ? 'Напишите по-сербски' : 'Напишите по-русски'}
      </p>
      <div class="prompt-bubble">
        <TappableText
          text={exercise.prompt}
          lang={exercise.promptLang}
          script={script}
          cyrOverride={exercise.promptCyr}
        />
      </div>

      {specialChars.length > 0 && (
        <div class="diacritic-bar" aria-label="Специальные буквы сербского">
          {specialChars.map((ch) => (
            <button
              key={ch}
              type="button"
              disabled={disabled}
              class="diacritic-chip"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertChar(ch)}
            >
              {ch}
            </button>
          ))}
        </div>
      )}

      <textarea
        ref={inputRef}
        class="type-input"
        rows={3}
        disabled={disabled}
        value={value}
        placeholder={
          exercise.answerLang === 'sr'
            ? script === 'cyr'
              ? 'Введите ответ кириллицей или латиницей…'
              : 'Введите ответ на сербском…'
            : 'Введите перевод…'
        }
        autoCapitalize="off"
        autoCorrect="off"
        spellcheck={false}
        onInput={(e) => onChange((e.target as HTMLTextAreaElement).value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (value.trim().length > 0) onSubmit();
          }
        }}
      />
    </div>
  );
}
