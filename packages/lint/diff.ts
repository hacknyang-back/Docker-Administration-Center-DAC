export type DiffLine = { op: ' ' | '+' | '-'; text: string };

/** Line diff via LCS: O(n·m) memory, so only between the first and the last line that differ, and above ~2k × 2k lines as one block replaced by another. */
export function lineDiff(a: string, b: string): DiffLine[] {
  let A = a.split('\n'), B = b.split('\n'), n = 0, m = 0;
  while (n < A.length && n < B.length && A[n] === B[n]) n++;
  while (m < A.length - n && m < B.length - n && A[A.length - 1 - m] === B[B.length - 1 - m]) m++;
  const same = (xs: string[]) => xs.map((text): DiffLine => ({ op: ' ', text })), head = same(A.slice(0, n)), tail = same(m ? A.slice(-m) : []);
  A = A.slice(n, A.length - m); B = B.slice(n, B.length - m);
  if (A.length * B.length > 4_000_000) return [...head, ...A.map((text): DiffLine => ({ op: '-', text })), ...B.map((text): DiffLine => ({ op: '+', text })), ...tail];
  const L = Array.from({ length: A.length + 1 }, () => new Array<number>(B.length + 1).fill(0));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: DiffLine[] = []; let i = 0, j = 0;
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) { out.push({ op: ' ', text: A[i] }); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) out.push({ op: '-', text: A[i++] });
    else out.push({ op: '+', text: B[j++] });
  }
  while (i < A.length) out.push({ op: '-', text: A[i++] });
  while (j < B.length) out.push({ op: '+', text: B[j++] });
  return [...head, ...out, ...tail];
}
