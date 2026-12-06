/**
 * Sentence tokenization for:
 *  1. Vocabulary coverage checks and tap-to-gloss segmentation
 *  2. Word-bank tile extraction (with smart sentence-initial lowercasing)
 */

/** Matches a word token (letters/digits, allowing internal hyphens or apostrophes) OR `___` blank. */
const TOKEN_RE = /___|\p{L}(?:[\p{L}\p{N}'’-]*\p{L}|\p{N}*)?|\p{N}+/gu;

/** Sentence-ending punctuation that causes the next word to be capitalized orthographically. */
const SENTENCE_END_RE = /[.!?…]/;

export interface TextSegment {
  text: string;
  isWord: boolean;
  /** Lowercased token when `isWord` is true. */
  lower?: string;
}

/** Extracts word tokens in appearance order, preserving original casing. */
export function extractTokens(text: string): string[] {
  return Array.from(text.normalize('NFC').matchAll(TOKEN_RE), (m) => m[0]);
}

/** Splits text into alternating non-word and word segments so UI can render tap-able words. */
export function segmentText(text: string): TextSegment[] {
  const normalized = text.normalize('NFC');
  const out: TextSegment[] = [];
  let lastIndex = 0;
  for (const match of normalized.matchAll(TOKEN_RE)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      out.push({ text: normalized.slice(lastIndex, start), isWord: false });
    }
    const word = match[0];
    out.push({ text: word, isWord: true, lower: word.toLowerCase() });
    lastIndex = start + word.length;
  }
  if (lastIndex < normalized.length) {
    out.push({ text: normalized.slice(lastIndex), isWord: false });
  }
  return out;
}

function lowercaseFirstChar(word: string): string {
  if (!word) return word;
  const [first, ...rest] = Array.from(word);
  return (first?.toLowerCase() ?? '') + rest.join('');
}

function isMultiLetterAllCaps(word: string): boolean {
  const letters = Array.from(word).filter((ch) => /\p{L}/u.test(ch));
  return letters.length >= 2 && letters.every((ch) => /\p{Lu}/u.test(ch));
}

/**
 * Produces word-bank tiles from a sentence:
 * - Words at the start of a sentence (first token, or first token after `. ! ? …`)
 *   have their initial capital letter lowercased so capitalization doesn't give away the first tile,
 *   UNLESS the word is in `preserveCaseWords` (e.g. proper names like Marko, Ana, Rusija) or is an acronym.
 * - Words capitalized mid-sentence (e.g. `iz Beograda`, `Доброе утро, Марко!`) keep their capital letter automatically.
 */
export function toWordBankTiles(text: string, preserveCaseWords: Iterable<string> = []): string[] {
  const preserveLower = new Set<string>();
  for (const w of preserveCaseWords) preserveLower.add(w.normalize('NFC').toLowerCase());

  const segments = segmentText(text);
  const tiles: string[] = [];
  let atSentenceStart = true;

  for (const seg of segments) {
    if (!seg.isWord) {
      if (SENTENCE_END_RE.test(seg.text)) atSentenceStart = true;
      continue;
    }
    const word = seg.text;
    if (word === '___') {
      atSentenceStart = false;
      continue;
    }
    if (
      atSentenceStart &&
      !preserveLower.has(word.toLowerCase()) &&
      !isMultiLetterAllCaps(word) &&
      // Single-letter capitalized words like Russian «Я» -> «я», Serbian «A» -> «a»
      /^\p{Lu}/u.test(word)
    ) {
      tiles.push(lowercaseFirstChar(word));
    } else {
      tiles.push(word);
    }
    atSentenceStart = false;
  }

  return tiles;
}

/**
 * Greedily covers a sequence of lowercased tokens using single-word and multi-word entries
 * in `knownForms` (where multi-word phrases are stored space-separated, e.g. `"dobar dan"`).
 * Returns the list of uncovered tokens (empty array = 100% covered).
 */
export function findUncoveredTokens(
  tokens: readonly string[],
  knownForms: ReadonlySet<string>,
  ignoredNames: ReadonlySet<string> = new Set(),
  maxPhraseLen = 5,
): string[] {
  const lower = tokens.map((t) => t.toLowerCase());
  const uncovered: string[] = [];

  let i = 0;
  while (i < lower.length) {
    const tok = lower[i]!;
    if (tok === '___' || /^\d+$/.test(tok) || ignoredNames.has(tok)) {
      i++;
      continue;
    }

    let matchedLen = 0;
    const limit = Math.min(maxPhraseLen, lower.length - i);
    for (let len = limit; len >= 1; len--) {
      const candidate = lower.slice(i, i + len).join(' ');
      if (knownForms.has(candidate)) {
        matchedLen = len;
        break;
      }
    }

    if (matchedLen > 0) {
      i += matchedLen;
    } else {
      uncovered.push(tokens[i]!);
      i++;
    }
  }

  return uncovered;
}
