export type ImportRow = { german: string; french: string; ok: boolean };

const DE_HINT = /^(der|die|das|ein|eine|sich)\s|[äöüßÄÖÜ]|\b(en|ern|eln)\b$/i;
const FR_HINT = /^(le|la|les|l'|l’|un|une|des|du)\s?|[éèêàçùûôî]/i;

/** Split one line into [left, right] using the most likely separator (Quizlet tab first). */
export function splitLine(line: string): [string, string] | null {
  const seps = [/\t+/, /\s*=\s*/, /\s*;\s*/, /\s+[-–—:]\s+/];
  for (const s of seps) {
    const m = line.match(s);
    if (m && m.index !== undefined && m.index > 0) {
      return [line.slice(0, m.index), line.slice(m.index + m[0].length)];
    }
  }
  const i = line.lastIndexOf(",");
  if (i > 0) return [line.slice(0, i), line.slice(i + 1)];
  return null;
}

/** Parse pasted text (Quizlet, Excel, Word) into German/French rows; swaps columns if French is on the left. */
export function parseImport(text: string): ImportRow[] {
  const pairs = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => ({ line, pair: splitLine(line) }))
    .map(({ line, pair }) => pair ? [pair[0].trim(), pair[1].trim()] as [string, string] : [line, ""] as [string, string]);
  // Ignore a bilingual column heading, not a vocabulary entry.
  const first = pairs[0];
  const isGermanHeading = (s: string) => /^(allemand|deutsch|german)$/i.test(s);
  const isFrenchHeading = (s: string) => /^(français|francais|französisch|french)$/i.test(s);
  if (first && ((isGermanHeading(first[0]) && isFrenchHeading(first[1])) || (isFrenchHeading(first[0]) && isGermanHeading(first[1])))) pairs.shift();
  // Decide orientation for the whole paste.
  let score = 0;
  for (const p of pairs) {
    if (DE_HINT.test(p[0])) score++;
    if (FR_HINT.test(p[0])) score--;
    if (DE_HINT.test(p[1])) score--;
    if (FR_HINT.test(p[1])) score++;
  }
  const swap = score < 0;
  return pairs.map((p) => {
    const [german, french] = swap ? [p[1], p[0]] : p;
    return { german, french, ok: !!german && !!french };
  });
}

export const normGerman = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Indexes of rows whose German word is already in the list or appears earlier in the paste. */
export function duplicateIndexes(rows: { german: string }[], existing: string[]): Set<number> {
  const seen = new Set(existing.map(normGerman));
  const dup = new Set<number>();
  rows.forEach((r, i) => {
    const k = normGerman(r.german);
    if (!k) return;
  if (seen.has(k)) dup.add(i); else seen.add(k);
  });
  return dup;
}

export function importSummary(rows: ImportRow[] | null) {
  const duplicates = duplicateIndexes(rows ?? [], []);
  return {
    duplicates,
    validRows: (rows ?? []).filter((r, i) => r.german.trim() && r.french.trim() && !duplicates.has(i)),
    incomplete: rows?.some((r) => !r.german.trim() || !r.french.trim()) ?? false,
  };
}

/** Ids of words whose German form appears more than once (ignoring case/spacing); first occurrence is NOT a duplicate. */
export function duplicateWordIds(words: { id: string; german: string }[]): Set<string> {
  const counts = new Map<string, number>();
  for (const w of words) {
    const k = normGerman(w.german);
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const w of words) {
    const k = normGerman(w.german);
    if (!k || (counts.get(k) ?? 0) < 2) continue;
    if (seen.has(k)) dup.add(w.id); else seen.add(k);
  }
  return dup;
}

/** True if another word (different id) has the same German form, ignoring case/spacing. */
export function isDuplicateGerman(german: string, wordId: string, words: { id: string; german: string }[]): boolean {
  const k = normGerman(german);
  if (!k) return false;
  return words.some((w) => w.id !== wordId && normGerman(w.german) === k);
}
