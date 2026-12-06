import { useEffect, useState } from 'preact/hooks';
import { course } from '../../content';
import type { ScriptMode } from '../../content/types';
import { toLatin, formatSerbian } from '../../lib/translit';
import { segmentText } from '../../lib/tokenize';

interface TappableTextProps {
  text: string;
  lang: 'sr' | 'ru';
  script: ScriptMode;
  cyrOverride?: string;
}

function lookupGlossForTokenAt(
  wordSegments: Array<{ idx: number; latinLower: string }>,
  posInWords: number,
): { matchedPhrase: string; gloss: string } | null {
  // First check multi-word phrases of length 4..2 spanning `posInWords`, then single word.
  for (let len = 4; len >= 2; len--) {
    for (let start = Math.max(0, posInWords - len + 1); start <= posInWords; start++) {
      if (start + len > wordSegments.length) continue;
      const phrase = wordSegments
        .slice(start, start + len)
        .map((w) => w.latinLower)
        .join(' ');
      const gloss = course.glossary[phrase];
      if (gloss) return { matchedPhrase: phrase, gloss };
    }
  }
  const single = wordSegments[posInWords]?.latinLower;
  if (single && course.glossary[single]) {
    return { matchedPhrase: single, gloss: course.glossary[single]! };
  }
  return null;
}

/**
 * Renders prompt text. When `lang === 'sr'`, words known in the course glossary get a subtle
 * dotted underline and show a Russian hint popover on tap (without any penalty).
 */
export function TappableText({ text, lang, script, cyrOverride }: TappableTextProps) {
  const [openSegIdx, setOpenSegIdx] = useState<number | null>(null);

  useEffect(() => {
    setOpenSegIdx(null);
  }, [text, script]);

  if (lang === 'ru') {
    return <span class="prompt-text">{text}</span>;
  }

  const displayed = formatSerbian(text, script, cyrOverride);
  const segments = segmentText(displayed);

  const wordPositions: Array<{ idx: number; latinLower: string }> = [];
  const segIndexToWordPos = new Map<number, number>();

  segments.forEach((seg, idx) => {
    if (seg.isWord) {
      const latinLower = toLatin(seg.text).toLowerCase();
      segIndexToWordPos.set(idx, wordPositions.length);
      wordPositions.push({ idx, latinLower });
    }
  });

  return (
    <span class="prompt-text" onClick={() => setOpenSegIdx(null)}>
      {segments.map((seg, idx) => {
        if (!seg.isWord) return <span key={idx}>{seg.text}</span>;
        const wPos = segIndexToWordPos.get(idx)!;
        const found = lookupGlossForTokenAt(wordPositions, wPos);
        if (!found) return <span key={idx}>{seg.text}</span>;
        const isOpen = openSegIdx === idx;
        return (
          <span key={idx} class="gloss-wrap">
            <button
              type="button"
              class="gloss-word"
              onClick={(e) => {
                e.stopPropagation();
                setOpenSegIdx(isOpen ? null : idx);
              }}
            >
              {seg.text}
            </button>
            {isOpen && (
              <span class="gloss-popover" role="tooltip">
                <strong>{formatSerbian(found.matchedPhrase, script)}</strong> — {found.gloss}
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}
