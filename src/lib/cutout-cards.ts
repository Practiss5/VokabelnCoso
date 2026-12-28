export type CardWord = { german: string; french: string };
export const CARDS_PER_SHEET = 12;

/** Pad before mirroring: a final empty card must stay behind its empty front. */
export function cardSheets(words: readonly CardWord[]) {
  const sheets: { front: (CardWord | null)[]; back: (CardWord | null)[] }[] = [];
  for (let offset = 0; offset < words.length; offset += CARDS_PER_SHEET) {
    const front = Array.from({ length: CARDS_PER_SHEET }, (_, i) => words[offset + i] ?? null);
    const back = front.map((_, i) => front[i % 2 === 0 ? i + 1 : i - 1] ?? null);
    sheets.push({ front, back });
  }
  return sheets;
}