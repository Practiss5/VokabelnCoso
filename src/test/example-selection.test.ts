import { describe, expect, it } from "vitest";
import { exampleSelectionSchema, exampleWordIds, selectedExampleWords } from "../lib/example-selection";

const listId = "11111111-1111-4111-8111-111111111111";
const first = "22222222-2222-4222-8222-222222222222";
const second = "33333333-3333-4333-8333-333333333333";

describe("sélection explicite des phrases IA", () => {
  it("refuse la génération de toute la liste sans sélection", () => {
    expect(exampleSelectionSchema.safeParse({ listId }).success).toBe(false);
    expect(exampleSelectionSchema.safeParse({ listId, wordIds: [] }).success).toBe(false);
  });
  it("ne retient que les mots cochés, même avec une phrase existante", () => {
    const words = [{ id: first, example_de: "Ich habe einen [Hund]." }, { id: second, example_de: "" }];
    expect(selectedExampleWords(words, [first])).toEqual([words[0]]);
  });
  it("conserve la génération individuelle et déduplique la sélection", () => {
    expect(exampleWordIds(exampleSelectionSchema.parse({ listId, wordId: first }))).toEqual([first]);
    expect(exampleWordIds(exampleSelectionSchema.parse({ listId, wordIds: [first, first, second] }))).toEqual([first, second]);
  });
  it("refuse une sélection ambiguë ou dépassant un lot de 40", () => {
    expect(exampleSelectionSchema.safeParse({ listId, wordId: first, wordIds: [second] }).success).toBe(false);
    expect(exampleSelectionSchema.safeParse({ listId, wordIds: Array.from({ length: 41 }, () => first) }).success).toBe(false);
  });
});