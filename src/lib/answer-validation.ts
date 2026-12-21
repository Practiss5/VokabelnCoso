import { checkVerbForms, cleanSpoken, diagnoseAnswer, isSpokenCorrect, isWrittenCorrect, parseCloze, verbForms, type Word } from "@/lib/vocab";
import { z } from "zod";
import { checkNounForms, nounPluralForms } from "@/lib/noun-plural";

/** Version of the answer format sent by this app; payloads without `_v` come from version 1. */
export const ANSWER_FORMAT = 2;

const text = (v: unknown, max: number) => typeof v === "string" ? v.slice(0, max) : typeof v === "number" ? String(v) : undefined;
const formFields = (v: unknown, n: number) => Array.isArray(v) && v.length >= n && v.slice(0, n).every((x) => typeof x === "string")
  ? (v.slice(0, n) as string[]).map((x) => x.slice(0, 500)) : undefined;

/**
 * Brings an answer stored by an earlier version of the app (offline queue, cached tab) to the
 * current format before it is validated, so that an update never discards a kept answer.
 * When the format changes, add the conversion here and raise ANSWER_FORMAT.
 */
export function upgradeAnswerPayload(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  let src = raw as Record<string, unknown>;
  // A whole queue entry sent by a tab that predates the versioned queue.
  if (src["_word"] === undefined && src["args"] && typeof src["args"] === "object") src = src["args"] as Record<string, unknown>;
  const out: Record<string, unknown> = { _v: typeof src["_v"] === "number" ? src["_v"] : 1, _word: src["_word"] };
  let mode = src["_mode"];
  let kind = src["_input_kind"];
  if (kind !== "guided_verb" && kind !== "dictation" && kind !== "written") kind = undefined;
  // Mode names used before the directions and the dictation kind existed.
  if (mode === "dictation") { mode = "typing"; kind ??= "dictation"; }
  else if (mode === "listen") mode = "listen_de_fr";
  out["_mode"] = mode;
  if (typeof src["_correct"] === "boolean") out["_correct"] = src["_correct"];
  const given = text(src["_given"], 2000);
  if (given !== undefined) out["_given"] = given;
  const error = text(src["_error"], 30);
  if (error !== undefined) out["_error"] = error;
  if (Array.isArray(src["_alternatives"])) out["_alternatives"] = src["_alternatives"].filter((x): x is string => typeof x === "string").slice(0, 10).map((x) => x.slice(0, 500));
  // An unreadable homework reference must not lose the answer: it still counts for personal progress.
  if (z.uuid().safeParse(src["_homework"]).success) out["_homework"] = src["_homework"];
  const noun = formFields(src["_noun_forms"], 2);
  if (noun) out["_noun_forms"] = noun;
  const verb = formFields(src["_verb_forms"], 3);
  if (verb) out["_verb_forms"] = verb;
  else if (kind === "guided_verb") kind = undefined;
  if (kind) out["_input_kind"] = kind;
  return out;
}

export const answerSchema = z.object({
  _v: z.number().int().min(1).max(999).optional(),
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