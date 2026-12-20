import { checkVerbForms, cleanSpoken, diagnoseAnswer, isSpokenCorrect, isWrittenCorrect, parseCloze, verbForms, type Word } from "@/lib/vocab";
import { z } from "zod";
import { checkNounForms, nounPluralForms } from "@/lib/noun-plural";

export const answerSchema = z.object({
  _word: z.uuid(),
  _mode: z.enum(["flashcard", "choice", "choice_de_fr", "choice_fr_de", "listen_de_fr", "listen_fr_de", "typing", "context", "speaking"]),
  _correct: z.boolean().optional(), // Legacy queue compatibility; objective modes never trust it.
  _given: z.string().max(2000).optional(),
  _alternatives: z.array(z.string().max(500)).max(10).optional(),
  _error: z.string().max(30).optional(),
  _homework: z.uuid().optional(),
  _noun_forms: z.tuple([z.string().max(500), z.string().max(500)]).optional(),
  _input_kind: z.enum(["guided_verb", "dictation", "written"]).optional(),
  _verb_forms: z.tuple([z.string().max(500), z.string().max(500), z.string().max(500)]).optional(),
});

/** Shared immediate/server verdict. Missing kind preserves previously queued answers. */
export function validateWrittenInput(german: string, given: string, kind?: "guided_verb" | "dictation" | "written", fields?: string[]) {
  const verb = verbForms(german);
  if (kind === "guided_verb") {
    const result = verb ? checkVerbForms(fields ?? [], verb) : { ok: [false, false, false], verdict: "wrong" as const };
    return { ...result, correct: result.verdict === "correct" };
  }
  const correct = isWrittenCorrect(given, german) || (verb !== null && checkVerbForms(given.split(","), verb).verdict === "correct");
  return { correct, ok: [correct], verdict: correct ? "correct" as const : "wrong" as const };
}

export function validateAnswer(word: Word, input: z.infer<typeof answerSchema>, requirePlural = false) {
  const noun = requirePlural && input._mode === "typing" ? nounPluralForms(word.german) : null;
  const given = input._input_kind === "guided_verb" && input._verb_forms ? input._verb_forms.map((v) => v.trim()).join(", ")
    : noun && input._noun_forms ? input._noun_forms.map((v) => v.trim()).join(", ") : input._given ?? "";
  let correct: boolean;
  if (input._mode === "flashcard") {
    // Flashcards are explicitly self-assessed. Changing this exercise requires approval.
    correct = input._correct === true;
  } else if (/^(choice|listen)/.test(input._mode)) {
    const expected = input._mode.endsWith("fr_de") ? word.german : word.french;
    correct = given === expected;
  } else if (input._mode === "context") {
    const cloze = parseCloze(word.example_de ?? "");
    if (!cloze) throw new Error("Exercice indisponible.");
    correct = isWrittenCorrect(given, cloze.answer);
  } else if (input._mode === "speaking") {
    correct = isSpokenCorrect(input._alternatives ?? [given], word.german);
  } else if (noun) {
    correct = checkNounForms(input._noun_forms ?? ["", ""], noun).every(Boolean);
  } else {
    correct = validateWrittenInput(word.german, given, input._input_kind, input._verb_forms).correct;
  }
  const error = correct ? null : input._mode === "context" ? "context" : /^(choice|listen)/.test(input._mode) ? "translation" : diagnoseAnswer(input._mode === "speaking" ? cleanSpoken(given) : given, word.german) ?? "unknown";
  return { correct, error, given };
}