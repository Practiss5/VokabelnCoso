import { z } from "zod";

export const EXAMPLE_BATCH_SIZE = 40;

export const exampleSelectionSchema = z.object({
  listId: z.string().uuid(),
  wordId: z.string().uuid().optional(),
  wordIds: z.array(z.string().uuid()).min(1).max(EXAMPLE_BATCH_SIZE).optional(),
}).refine((data) => Boolean(data.wordId) !== Boolean(data.wordIds), {
  message: "Sélectionnez les mots pour lesquels proposer une phrase.",
});

export function exampleWordIds(data: z.infer<typeof exampleSelectionSchema>): string[] {
  return [...new Set(data.wordId ? [data.wordId] : data.wordIds ?? [])];
}

export function selectedExampleWords<T extends { id: string }>(words: T[], ids: string[]): T[] {
  const selected = new Set(ids);
  return words.filter((word) => selected.has(word.id));
}