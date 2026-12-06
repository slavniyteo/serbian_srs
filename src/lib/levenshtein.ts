/**
 * Optimal String Alignment (Damerau–Levenshtein without multiple edits on same substring):
 * insertions, deletions, substitutions, and adjacent transpositions each cost 1.
 * Operates on Unicode code points rather than UTF-16 code units.
 */
export function editDistance(aStr: string, bStr: string): number {
  if (aStr === bStr) return 0;
  const a = Array.from(aStr);
  const b = Array.from(bStr);
  const n = a.length;
  const m = b.length;
  if (n === 0) return m;
  if (m === 0) return n;

  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 0; i <= n; i++) dp[i]![0] = i;
  for (let j = 0; j <= m; j++) dp[0]![j] = j;

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(
        dp[i - 1]![j]! + 1, // deletion
        dp[i]![j - 1]! + 1, // insertion
        dp[i - 1]![j - 1]! + cost, // substitution
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, dp[i - 2]![j - 2]! + 1); // adjacent transposition
      }
      dp[i]![j] = best;
    }
  }

  return dp[n]![m]!;
}
