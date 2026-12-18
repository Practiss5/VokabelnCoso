import { describe, expect, it } from "vitest";
import { nounPluralForms, checkNounForms } from "@/lib/noun-plural";
import { answerSchema, validateAnswer } from "@/lib/answer-validation";
import { homeworkStatus, buildHomeworkPractice } from "@/lib/vocab";

const word = { id: "11111111-1111-4111-8111-111111111111", german: "das Haus, ”-er", french: "la maison" };
const input = (singular: string, plural: string) => answerSchema.parse({ _word: word.id, _mode: "typing", _correct: true, _given: "das Haus", _noun_forms: [singular, plural] });
describe("optional homework plural writing", () => {
  it("handles long malformed imported nouns without backtracking", () => {
    const spaces = " ".repeat(20_000);
    const started = performance.now();
    expect(nounPluralForms(`der Hund${spaces},${spaces}-e${spaces}!`)).toBeNull();
    expect(nounPluralForms(`der ${spaces}, -e`)).toBeNull();
    expect(nounPluralForms(`der Hund${spaces},${spaces}-e${spaces}`)?.plural).toBe("die Hunde");
    expect(performance.now() - started).toBeLessThan(1_000);
  });
  it("keeps parenthesized plural notation and rejects extra separators", () => {
    expect(nounPluralForms("das Haus (”-er)")?.plural).toBe("die Häuser");
    expect(nounPluralForms("das Haus, ”-er, autre")).toBeNull();
    expect(nounPluralForms("das Haus (”-er))")).toBeNull();
  });
  it("accepts the complete plural with or without its article", () => {
    const noun = nounPluralForms(word.german);
    expect(noun?.plural).toBe("die Häuser");
    if (!noun) throw new Error("Missing noun");
    expect(checkNounForms(["das Haus", "die Häuser"], noun)).toEqual([true, true]);
    expect(checkNounForms(["das Haus", "Häuser"], noun)).toEqual([true, true]);
  });
  it("accepts only the plural ending, including textbook dead-key notations", () => {
    for (const plural of ["¨-er", '"-er', "”-er", "-er", "er"]) {
      expect(validateAnswer(word, input("das Haus", plural), true).correct).toBe(true);
    }
    expect(validateAnswer({ ...word, german: "die Strasse, -n" }, input("die Strasse", "n"), true).correct).toBe(true);
  });
  it("requires both fields and the correct singular article on the server", () => {
    expect(validateAnswer(word, input("der Haus", "die Häuser"), true).correct).toBe(false);
    expect(validateAnswer(word, input("das Haus", ""), true).correct).toBe(false);
    expect(validateAnswer(word, input("das Haus", "die Hunden"), true).correct).toBe(false);
    expect(validateAnswer(word, answerSchema.parse({ _word: word.id, _mode: "typing", _given: "das Haus", _correct: true }), true).correct).toBe(false);
  });
  it("preserves single-field validation for old homework and nouns without a known plural", () => {
    const old = answerSchema.parse({ _word: word.id, _mode: "typing", _given: "das Haus" });
    expect(validateAnswer(word, old).correct).toBe(true);
    expect(validateAnswer({ ...word, german: "das Haus" }, old, true).correct).toBe(true);
    expect(nounPluralForms("fahren, er fährt, ist gefahren")).toBeNull();
    expect(nounPluralForms("die Grosseltern (Pl.)")).toBeNull();
  });
  it("derives explicit full plurals and invariant endings without guessing absent ones", () => {
    expect(nounPluralForms("der Lehrer, -")?.plural).toBe("die Lehrer");
    expect(nounPluralForms("der Mann, die Männer")?.plural).toBe("die Männer");
    expect(nounPluralForms("das Kino, -s")?.plural).toBe("die Kinos");
    expect(nounPluralForms("die Stadt, ”-e")?.plural).toBe("die Städte");
  });
  it("keeps normal homework completed but excludes untagged typing from plural homework", () => {
    const review = { word_id: word.id, mode: "typing", correct: true, created_at: "2026-12-12T09:00:00Z", homework_id: null };
    const start = "2026-12-12T08:00:00Z", due = "2026-12-13T08:00:00Z";
    expect(homeworkStatus([word.id], [review], start, due, { typing: 1 }, "hw").done).toBe(true);
    expect(homeworkStatus([word.id], [review], start, due, { typing: 1, require_plural: true }, "hw").done).toBe(false);
    expect(buildHomeworkPractice([word], [review], "typing", { typing: 1, require_plural: true }, start, due, "hw")).toHaveLength(1);
    expect(homeworkStatus([word.id], [{ ...review, homework_id: "hw" }], start, due, { typing: 1, require_plural: true }, "hw").done).toBe(true);
  });
});