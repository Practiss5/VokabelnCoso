import { describe, expect, it } from "vitest";
import { answerSchema, upgradeAnswerPayload, validateAnswer } from "@/lib/answer-validation";

const word = { id: "11111111-1111-4111-8111-111111111111", german: "die Stạdt", french: "la ville", example_de: "Ich sehe [die Stadt]." };
const judge = (mode: string, given: string, claimed = true) => validateAnswer(word, answerSchema.parse({ _word: word.id, _mode: mode, _given: given, _correct: claimed }));
describe("server answer validation", () => {
  it("ignores forged correctness for QCM and audio in both directions", () => {
    for (const mode of ["choice_de_fr", "listen_de_fr"]) {
      expect(judge(mode, "le chien").correct).toBe(false);
      expect(judge(mode, "la ville", false).correct).toBe(true);
    }
    for (const mode of ["choice_fr_de", "listen_fr_de"]) {
      expect(judge(mode, "der Hund").correct).toBe(false);
      expect(judge(mode, word.german, false).correct).toBe(true);
    }
  });
  it("preserves written spaces and textbook marks tolerance", () => {
    expect(judge("typing", "dieStadt", false).correct).toBe(true);
    expect(judge("typing", "der Stadt").correct).toBe(false);
    expect(judge("typing", "").correct).toBe(false);
  });
  it("verifies all guided verb forms", () => {
    const verb = { ...word, german: "fahren, er fährt, ist gefahren" };
    for (const [given, expected] of [["fahren, fährt, ist gefahren", true], ["fahren, fährt, hat gegangen", false]] as const) {
      expect(validateAnswer(verb, answerSchema.parse({ _word: word.id, _mode: "typing", _given: given, _correct: !expected })).correct).toBe(expected);
    }
  });
  it("accepts complete dictated verb forms without commas, independently of claimed correctness", () => {
    const verb = { ...word, german: "fahren, er fährt, ist gefahren" };
    const result = validateAnswer(verb, answerSchema.parse({ _word: word.id, _mode: "typing", _given: "fahren er fährt ist gefahren", _correct: false }));
    expect(result).toEqual({ correct: true, error: null, given: "fahren er fährt ist gefahren" });
  });
  it("still rejects missing, incorrect or reordered dictated verb forms", () => {
    const verb = { ...word, german: "fahren, er fährt, ist gefahren" };
    for (const given of ["fahren er fährt", "fahren er fährt hat gefahren", "fahren ist gefahren er fährt"]) {
      expect(validateAnswer(verb, answerSchema.parse({ _word: word.id, _mode: "typing", _given: given, _correct: true })).correct).toBe(false);
    }
  });
  it("uses the actual guided fields rather than a conflicting full-string answer", () => {
    const verb = { ...word, german: "fahren, er fährt, ist gefahren" };
    const input = { _word: word.id, _mode: "typing", _input_kind: "guided_verb", _given: verb.german, _correct: true };
    expect(validateAnswer(verb, answerSchema.parse({ ...input, _verb_forms: ["fahren", "", ""] })).correct).toBe(false);
    expect(validateAnswer(verb, answerSchema.parse(input)).correct).toBe(false);
    expect(validateAnswer(verb, answerSchema.parse({ ...input, _given: "wrong", _verb_forms: ["fahren", "fährt", "ist gefahren"] })))
      .toEqual({ correct: true, error: null, given: "fahren, fährt, ist gefahren" });
  });
  it("checks context and speech independently of the claimed result", () => {
    const clozeWord = { ...word, example_de: "Ich sehe [die Stadt]." };
    expect(validateAnswer(clozeWord, answerSchema.parse({ _word: word.id, _mode: "context", _given: "dieStadt", _correct: false })).correct).toBe(true);
    expect(judge("speaking", "der Hund").correct).toBe(false);
    expect(judge("speaking", "die Stadt", false).correct).toBe(true);
  });
  it("rejects invalid mode, oversized input and invalid word identifiers", () => {
    expect(() => answerSchema.parse({ _word: "bad", _mode: "typing" })).toThrow();
    expect(() => answerSchema.parse({ _word: word.id, _mode: "admin" })).toThrow();
    expect(() => answerSchema.parse({ _word: word.id, _mode: "typing", _given: "x".repeat(2001) })).toThrow();
  });
  it("accepts answers stored by earlier versions of the app", () => {
    const up = (raw: object) => answerSchema.parse(upgradeAnswerPayload(raw));
    expect(up({ _word: word.id, _mode: "listen", _given: "la ville", _correct: true, _homework: null })._mode).toBe("listen_de_fr");
    expect(up({ _word: word.id, _mode: "typing", _input_kind: "guided_verb", _given: "die Stadt" })._input_kind).toBeUndefined();
    expect(up({ _word: word.id, _mode: "typing", _given: "x", _homework: "not-an-id", _error: "e".repeat(80) })).toMatchObject({ _error: "e".repeat(30) });
    expect(up({ v: 2, at: 1, tries: 0, args: { _v: 2, _word: word.id, _mode: "typing", _given: "die Stadt" } })).toMatchObject({ _v: 2, _given: "die Stadt" });
    expect(validateAnswer(word, up({ _word: word.id, _mode: "dictation", _given: "die Stadt" })).correct).toBe(true);
  });
});
