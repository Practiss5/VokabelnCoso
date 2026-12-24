import { homeworkWordIds } from "@/lib/homework-words";
// Pure helpers for review sessions (tested in src/test/vocab.test.ts).

export type Word = { id: string; german: string; french: string; example_de?: string; example_fr?: string; audio_path?: string | null };
export type Progress = {
  word_id: string;
  due_at: string;
  repetitions: number;
  wrong_count: number;
  correct_count: number;
};

/** Normalise a typed German answer: case, spaces, umlaut spellings (ae→ä…), ß/ss.
 *  Dead keys count too: a¨ / a" / a + combining diaeresis all become ä. */
export function normalizeAnswer(s: string): string {
  const umlaut = (c: string) => (c === "a" ? "ä" : c === "o" ? "ö" : "ü");
  return s
    // Textbook marks under letters (ạ, a̱) are not real spelling: drop them.
    .normalize("NFD")
    .replace(/[\u0323\u0331\u0332]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(/([aou])["¨]/g, (_, c: string) => umlaut(c))
    .replace(/["¨]([aou])/g, (_, c: string) => umlaut(c))
    .replace(/ae/g, "ä")
    .replace(/oe/g, "ö")
    .replace(/ue/g, "ü")
    .replace(/ß/g, "ss");
}

export function isAnswerCorrect(typed: string, expected: string): boolean {
  if (!typed.trim()) return false;
  // Teachers may store alternatives separated by "/" (e.g. "der Junge / der Knabe").
  const options = expected.split("/").map((o) => normalizeAnswer(o));
  return options.includes(normalizeAnswer(typed));
}

/** Accepted forms of an expected answer: the full text, "/"-separated alternatives,
 *  and word-level choices ("Wer/Was ist das?" → "Wer ist das?", "Was ist das?"). */
export function answerOptions(expected: string): string[] {
  const out = new Set<string>([expected, ...expected.split("/")]);
  let variants = [""];
  for (const tok of expected.split(/(\s+)/)) {
    const alts = tok.includes("/") ? tok.split("/").filter(Boolean) : [tok];
    variants = variants.flatMap((v) => alts.map((a) => v + a)).slice(0, 32);
  }
  variants.forEach((v) => out.add(v));
  return [...out].filter((o) => o.trim());
}

/** Same accepted spelling as isWrittenCorrect: lowercase, umlaut-insensitive, no spaces nor punctuation. */
function squishWritten(s: string): string {
  return normalizeAnswer(s.normalize("NFD").replace(/[\u0323\u0331\u0332]/g, "")).replace(/[\s\u00a0,;.…·•?!:¿¡«»"'“”„‟’‘´`\-–—‑]/g, "");
}

/** Singular with article for nouns carrying a plural/note suffix ("die Stadt, ”-e" → "die Stadt"). */
function nounSingular(o: string): string | null {
  const s = o.trim();
  const sep = s.search(/[,(]/);
  if (sep <= 0) return null;
  const head = s.slice(0, sep).trimEnd();
  return /^(?:der|die|das)\s+\S/i.test(head) ? head : null;
}

/** Every spelling that counts as correct: full text, "/" variants, singular with article. */
function writtenVariants(expected: string): string[] {
  const out = new Set<string>();
  for (const o of answerOptions(expected)) {
    out.add(o);
    // Nouns like "die Stadt, ”-e": the singular with article is enough.
    const sing = nounSingular(o);
    if (sing) out.add(sing);
  }
  return [...out];
}

/** Written answers (Écriture & texte à trou): a space — extra, doubled or missing — is never an error. */
export function isWrittenCorrect(typed: string, expected: string): boolean {
  if (!typed.trim()) return false;
  const t = squishWritten(typed);
  return writtenVariants(expected).some((o) => squishWritten(o) === t);
}

/** Verbs stored with their forms ("fahren, er fährt, ist gefahren") → the 3 parts, else null. */
export function verbForms(german: string): [string, string, string] | null {
  if (german.includes("/")) return null;
  const p = german.split(",").map((s) => s.trim());
  const [a, b, c] = p;
  if (p.length !== 3 || !a || !b || !c) return null;
  if (/^(der|die|das)\s/i.test(a)) return null;
  if (!/^(er|sie|es)\s/i.test(b) || !/^(hat|ist)\s/i.test(c)) return null;
  return [a, b, c];
}

/** One guided box: the pronoun "er" may be left out of the present form. */
function verbPartOk(typed: string, expected: string, i: number): boolean {
  if (isWrittenCorrect(typed, expected)) return true;
  return i === 1 && isWrittenCorrect(typed, expected.replace(/^(er|sie|es)\s+/i, ""));
}

/** Guided verb answer: per-box result and overall verdict ("near" = only one-letter slips). */
export function checkVerbForms(typed: string[], forms: [string, string, string]): { ok: boolean[]; verdict: "correct" | "near" | "wrong" } {
  const ok = forms.map((f, i) => verbPartOk(typed[i] ?? "", f, i));
  if (ok.every(Boolean)) return { ok, verdict: "correct" };
  const near = forms.every((f, i) => ok[i] || isNearMiss(typed[i] ?? "", i === 1 ? f.replace(/^(er|sie|es)\s+/i, "") : f) || isNearMiss(typed[i] ?? "", f));
  return { ok, verdict: near ? "near" : "wrong" };
}

/** One wrong/missing/extra letter (article still right): worth a "Presque !" second try. */
export function isNearMiss(typed: string, expected: string): boolean {
  if (!typed.trim() || isWrittenCorrect(typed, expected)) return false;
  if (diagnoseAnswer(typed, expected) === "article") return false;
  const sq = (s: string) => normalizeAnswer(s).replace(/[^a-zäöüß]/g, "");
  const t = sq(typed);
  return answerOptions(expected).some((o) => {
    const sing = nounSingular(o);
    return [o, sing].some((x) => x && levenshtein(sq(x), t) === 1);
  });
}

/** One character of a wrong written answer: kept, wrong, or missing from what the student typed. */
export type DiffToken = { ch: string; state: "ok" | "wrong" | "missing" };

/** squishWritten, keeping for each kept character the slice of the original answer it came from. */
function squishWithMap(s: string): { text: string[]; ranges: [number, number][] } {
  const src = [...s];
  const text: string[] = [];
  const ranges: [number, number][] = [];
  const umlaut = (c: string) => (c === "a" ? "ä" : c === "o" ? "ö" : "ü");
  const norm = (c: string | undefined) => (c ?? "").normalize("NFD").replace(/[\u0323\u0331\u0332]/g, "").normalize("NFC").toLowerCase();
  const SEP = /[\s\u00a0,;.…·•?!:¿¡«»"'“”„‟’‘´`\u0300-\u036f\-–—‑]/;
  for (let i = 0; i < src.length; i++) {
    const c = norm(src[i]);
    // dead-key tréma ("a, ¨a, a + combining diaeresis): the tréma is consumed before punctuation is skipped
    if (c === '"' || c === "¨" || c === "\u0308") {
      const n = norm(src[i + 1]);
      if (n === "a" || n === "o" || n === "u") { text.push(umlaut(n)); ranges.push([i, i + 2]); i++; continue; }
    }
    if (SEP.test(c)) continue;
    if (c === "a" || c === "o" || c === "u") {
      const n = norm(src[i + 1]);
      if (n === '"' || n === "¨" || n === "\u0308") { text.push(umlaut(c)); ranges.push([i, i + 2]); i++; continue; }
      if (n === "e") { text.push(umlaut(c)); ranges.push([i, i + 2]); i++; continue; }
      text.push(c); ranges.push([i, i + 1]); continue;
    }
    if (c === "ß") { text.push("s", "s"); ranges.push([i, i + 1], [i + 1, i + 1]); continue; }
    text.push(c); ranges.push([i, i + 1]);
  }
  return { text, ranges };
}

/** Character-level compare of a wrong written answer with the closest accepted spelling:
 *  each typed character is kept or wrong, missing letters are reported. Null when correct. */
export function diffWritten(typed: string, expected: string): DiffToken[] | null {
  if (!typed.trim() || isWrittenCorrect(typed, expected)) return null;
  const { text, ranges } = squishWithMap(typed);
  if (!text.length) return null;
  let best: string[] | null = null;
  let bestDist = Infinity;
  for (const o of writtenVariants(expected)) {
    const e = [...squishWritten(o)];
    if (!e.length) continue;
    const d = levenshtein(text.join(""), e.join(""));
    if (d < bestDist) { bestDist = d; best = e; }
  }
  if (!best || bestDist === Infinity) return null;
  const m = text.length;
  const n = best.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)] as number[]);
  for (let j = 1; j <= n; j++) d[0]![j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (text[i - 1] === best![j - 1] ? 0 : 1));
  type Op = { kind: "ok" | "wrong"; p: number } | { kind: "missing"; ch: string };
  const ops: Op[] = [];
  let i = m;
  let j = n;
  while (i > 0 && j > 0) {
    const cost = text[i - 1] === best![j - 1] ? 0 : 1;
    if (d[i]![j] === d[i - 1]![j - 1]! + cost) { ops.push({ kind: cost ? "wrong" : "ok", p: i - 1 }); i--; j--; }
    else if (d[i]![j] === d[i - 1]![j]! + 1) { ops.push({ kind: "wrong", p: i - 1 }); i--; }
    else { ops.push({ kind: "missing", ch: best![j - 1]! }); j--; }
  }
  while (i > 0) { ops.push({ kind: "wrong", p: i - 1 }); i--; }
  while (j > 0) { ops.push({ kind: "missing", ch: best![j - 1]! }); j--; }
  ops.reverse();
  const src = [...typed];
  const tokens: DiffToken[] = [];
  let oi = 0;
  for (const op of ops) {
    if (op.kind === "missing") { tokens.push({ ch: op.ch, state: "missing" }); continue; }
    const [s, e] = ranges[op.p]!;
    if (oi < s) tokens.push({ ch: src.slice(oi, s).join(""), state: "ok" });
    tokens.push({ ch: src.slice(s, e).join(""), state: op.kind });
    oi = e;
  }
  if (oi < src.length) tokens.push({ ch: src.slice(oi).join(""), state: "ok" });
  return tokens;
}

export function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = a[i] as T;
    a[i] = a[j] as T;
    a[j] = t;
  }
  return a;
}

/** Four options (one correct) drawn from the same list: French, or German when reversed. */
export function buildChoices(target: Word, pool: Word[], rng: () => number = Math.random, reverse = false, count = 4): string[] {
  const key = reverse ? "german" : "french";
  const others = Array.from(
    new Set(pool.filter((w) => w.id !== target.id && w[key] !== target[key]).map((w) => w[key])),
  );
  const distractors = shuffle(others, rng).slice(0, count - 1);
  return shuffle([target[key], ...distractors], rng);
}

/**
 * Words to review now: new words and words whose due date has passed,
 * most overdue / most often missed first. If nothing is due, returns every
 * word ordered by due date (free practice) with caughtUp = true.
 */
export function orderQueue(
  words: Word[],
  progress: Progress[],
  now: Date,
  limit = DAILY_GOAL,
): { queue: Word[]; caughtUp: boolean } {
  const map = new Map(progress.map((p) => [p.word_id, p]));
  const scored = words.map((w) => {
    const p = map.get(w.id);
    const due = p ? new Date(p.due_at).getTime() : 0;
    return { w, p, due };
  });
  const dueNow = scored
    .filter((s) => !s.p || s.due <= now.getTime())
    .sort((a, b) => {
      // Previously missed words first, then most overdue, new words after.
      const wa = a.p ? a.p.wrong_count - a.p.correct_count : -Infinity;
      const wb = b.p ? b.p.wrong_count - b.p.correct_count : -Infinity;
      if (a.p && b.p && wa !== wb) return wb - wa;
      if (!!a.p !== !!b.p) return a.p ? -1 : 1;
      return a.due - b.due;
    });
  if (dueNow.length > 0) return { queue: dueNow.slice(0, limit).map((s) => s.w), caughtUp: false };
  return {
    queue: [...scored].sort((a, b) => a.due - b.due).slice(0, limit).map((s) => s.w),
    caughtUp: true,
  };
}

export const MODE_LABELS: Record<string, string> = {
  flashcard: "Cartes",
  choice: "QCM",
  speaking: "Prononciation",
  typing: "Écriture",
  context: "Phrase",
  dictation: "Dictée",
  listen: "QCM audio",
};

export type ErrorType = "article" | "spelling" | "translation" | "context";
export const ERROR_LABELS: Record<string, string> = {
  article: "Erreur d'article (der / die / das)",
  spelling: "Erreur d'orthographe",
  translation: "Erreur de traduction",
  context: "Erreur d'emploi dans la phrase",
};

const ARTICLES = ["der", "die", "das"];

function splitArticle(s: string): { article: string | null; noun: string } {
  const n = normalizeAnswer(s);
  const [first, ...rest] = n.split(" ");
  if (first && ARTICLES.includes(first) && rest.length) return { article: first, noun: rest.join(" ") };
  return { article: null, noun: n };
}

function levenshtein(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length]![b.length]!;
}

/** Classify a wrong typed German answer. Returns null when the answer is correct. */
export function diagnoseAnswer(typed: string, expected: string): ErrorType | null {
  if (isAnswerCorrect(typed, expected)) return null;
  let best: ErrorType = "translation";
  for (const opt of expected.split("/")) {
    const e = splitArticle(opt);
    const t = splitArticle(typed);
    if (e.article && t.noun === e.noun && t.article !== e.article) return "article";
    const dist = levenshtein(t.noun, e.noun);
    if (dist > 0 && dist <= (e.noun.length > 7 ? 2 : 1)) best = "spelling";
  }
  return best;
}

export type SkillRow = { word_id: string; skill: string; step: number };

/** A word is mastered only when written German AND recognition/translation are solid (step ≥ 3). */
export function isMastered(skills: SkillRow[]): boolean {
  const step = (k: string) => skills.find((s) => s.skill === k)?.step ?? 0;
  return step("writing") >= 3 && Math.max(step("recognition"), step("translation")) >= 3;
}

export const SKILL_LABELS: Record<string, string> = {
  recognition: "Reconnaissance",
  translation: "Traduction",
  writing: "Écriture",
  context: "En contexte",
};

export type DailyMode = "flashcard" | "choice" | "speaking" | "typing" | "context" | "dictation" | "listen";
export type SkillState = {
  word_id: string; skill: string; step: number; due_at: string;
  wrong_count: number; correct_count: number; last_reviewed_at: string | null;
};
export type DailyItem = { word: Word; mode: DailyMode; reason: "overdue" | "fragile" | "recent" | "new" };

const MODE_OF_SKILL: Record<string, DailyMode> = { recognition: "flashcard", translation: "choice", speaking: "speaking", writing: "typing", context: "context" };

/**
 * Daily 5–10 min session (≈12 items, one per word): overdue skills first,
 * then fragile words (often missed), then recently learnt words practised in
 * the next harder mode, then a few new words.
 */
export function buildDailySession(words: Word[], skills: SkillState[], now: Date, limit = 16): DailyItem[] {
  const t = now.getTime();
  const byWord = new Map<string, SkillState[]>();
  for (const s of skills) if (MODE_OF_SKILL[s.skill]) byWord.set(s.word_id, [...(byWord.get(s.word_id) ?? []), s]);
  const used = new Set<string>();
  const out: DailyItem[] = [];
  const push = (word: Word, mode: DailyMode, reason: DailyItem["reason"]) => {
    if (out.length >= limit || used.has(word.id)) return;
    used.add(word.id); out.push({ word, mode, reason });
  };
  const wmap = new Map(words.map((w) => [w.id, w]));

  // 1. Overdue: most overdue first, a word's weakest due skill.
  skills.filter((s) => MODE_OF_SKILL[s.skill] && new Date(s.due_at).getTime() <= t && wmap.has(s.word_id))
    .sort((a, b) => a.step - b.step || new Date(a.due_at).getTime() - new Date(b.due_at).getTime())
    .forEach((s) => push(wmap.get(s.word_id)!, MODE_OF_SKILL[s.skill]!, "overdue"));

  // 2. Fragile: missed at least twice and more errors than successes → write it.
  [...byWord.entries()]
    .map(([id, rows]) => ({ id, wrong: rows.reduce((n, r) => n + r.wrong_count, 0), ok: rows.reduce((n, r) => n + r.correct_count, 0) }))
    .filter((x) => x.wrong >= 2 && x.wrong >= x.ok && wmap.has(x.id))
    .sort((a, b) => b.wrong - a.wrong)
    .slice(0, 4)
    .forEach((x) => push(wmap.get(x.id)!, "typing", "fragile"));

  // 3. Recent: seen in the last 3 days, still young → next harder mode not yet solid.
  const order: DailyMode[] = ["flashcard", "choice", "speaking", "typing"];
  [...byWord.entries()]
    .filter(([id, rows]) => wmap.has(id) && rows.some((r) => r.last_reviewed_at && t - new Date(r.last_reviewed_at).getTime() < 3 * 864e5))
    .slice(0, 4)
    .forEach(([id, rows]) => {
      const step = (m: DailyMode) => rows.find((r) => MODE_OF_SKILL[r.skill] === m)?.step ?? 0;
      // Once the word is solid in isolation, use it in a sentence (if the teacher gave one).
      const mode = order.find((m) => step(m) < 2) ?? (hasCloze(wmap.get(id)!) ? "context" : "typing");
      push(wmap.get(id)!, mode, "recent");
    });

  // 4. New words: up to 3, introduced with cards.
  words.filter((w) => !byWord.has(w.id)).slice(0, 4).forEach((w) => push(w, "flashcard", "new"));
  return out;
}

export const REASON_LABELS: Record<DailyItem["reason"], string> = {
  overdue: "À revoir", fragile: "Mot fragile", recent: "Récemment appris", new: "Nouveau",
};
export const DAILY_GOAL = 20;

/** Split "Ich habe einen [Hund]." into the text around the gap and the expected answer. */
export function parseCloze(sentence: string | undefined): { before: string; answer: string; after: string } | null {
  const m = /^(.*?)\[([^\]]+)\](.*)$/s.exec(sentence ?? "");
  if (!m || !m[2]!.trim()) return null;
  return { before: m[1]!, answer: m[2]!.trim(), after: m[3]! };
}
export const hasCloze = (w: Word) => parseCloze(w.example_de) !== null;

/** Hint shown before the second try: first letter and length of the expected answer. */
export function clozeHint(answer: string): string {
  return answer.split(" ").map((p) => p[0] + "·".repeat(Math.max(0, p.length - 1))).join(" ");
}

export const HW_QCM_RATE = 0.8;
export const HW_WRITING_RATE = 0.6;
const QCM_OR_ABOVE = new Set(["choice", "choice_de_fr", "choice_fr_de", "listen_de_fr", "listen_fr_de", "speaking", "typing", "context"]);
const WRITING = new Set(["typing", "context"]);

export type HwMode = "flashcard" | "choice" | "choice_de_fr" | "choice_fr_de" | "listen_de_fr" | "listen_fr_de" | "speaking" | "typing" | "context";
export const HW_MODES: { id: HwMode; label: string }[] = [
  { id: "flashcard", label: "Cartes" },
  { id: "choice", label: "QCM mixte (les 2 sens)" },
  { id: "choice_de_fr", label: "QCM Allemand → Français" },
  { id: "choice_fr_de", label: "QCM Français → Allemand" },
  { id: "listen_de_fr", label: "QCM audio Allemand → Français" },
  { id: "listen_fr_de", label: "QCM audio Français → Allemand" },
  { id: "speaking", label: "Prononciation" },
  { id: "typing", label: "Écriture" },
  { id: "context", label: "Phrases à trou" },
];
export const HW_RATES = [0.6, 0.7, 0.8, 0.9, 1] as const;
export { homeworkTargets } from "@/lib/homework-targets";
export type QcmDirection = "mixed" | "fr_de" | "de_fr";
export const QCM_DIRECTIONS: { id: QcmDirection; label: string }[] = [
  { id: "mixed", label: "Mixte" },
  { id: "fr_de", label: "Français → Allemand" },
  { id: "de_fr", label: "Allemand → Français" },
];
export type HwRequirements = Partial<Record<HwMode, number>> & { choice_dir?: QcmDirection; require_plural?: boolean };
/** QCM direction saved in a homework; anything unknown (older homework) is mixed. */
export const qcmDirectionOf = (req: unknown): QcmDirection => {
  const d = (req as { choice_dir?: unknown } | null)?.choice_dir;
  return d === "fr_de" || d === "de_fr" ? d : "mixed";
};
/** Is this QCM question French → German? Mixed draws at random. */
export const qcmReverse = (dir: QcmDirection, rng: () => number = Math.random) =>
  dir === "fr_de" ? true : dir === "de_fr" ? false : rng() < 0.5;
/**
 * Answer kinds a homework mode needs per word. Mixed QCM needs both directions;
 * old answers saved as plain "choice" (before directions were recorded) count for both.
 */
export function hwModeNeeds(m: HwMode, req?: unknown): Set<string>[] {
  if (m === "choice") {
    const dir = qcmDirectionOf(req);
    if (dir === "fr_de") return [new Set(["choice", "choice_fr_de"])];
    if (dir === "de_fr") return [new Set(["choice", "choice_de_fr"])];
    return [new Set(["choice", "choice_de_fr"]), new Set(["choice", "choice_fr_de"])];
  }
  return [new Set([m])];
}
export type HwDirectionProgress = { key: "de_fr" | "fr_de"; label: string; got: number; covered: number; total: number };
export type HwPart = { key: string; label: string; got: number; need: number; rate: number; covered?: number; total?: number; directions?: HwDirectionProgress[] };
export type HomeworkReview = { word_id: string; created_at: string; mode?: string; correct?: boolean; homework_id?: string | null };

function homeworkWordState(id: string, kinds: Set<string>, reviews: HomeworkReview[]) {
  const attempts = reviews.filter((r) => r.word_id === id && kinds.has(r.mode ?? ""));
  return { correct: attempts.some((r) => r.correct === true), covered: attempts.length >= (attempts.some((r) => r.correct === false) ? 2 : 1) };
}

/**
 * Answers that count for one homework: those tagged with it (even after the deadline), plus untagged
 * answers given between assignment and deadline. Answers tagged with another homework never count.
 */
function homeworkReviews(reviews: HomeworkReview[], createdAt: string, dueAt: string, hwId?: string, req?: unknown) {
  const start = new Date(createdAt).getTime(), end = new Date(dueAt).getTime();
  return reviews.filter((r) => {
    if (typeof r.correct !== "boolean") return false;
    if (r.homework_id) return r.homework_id === hwId;
    // Plural-enabled homework needs its own server-verified writing answers.
    if (r.mode === "typing" && req && typeof req === "object" && "require_plural" in req && req.require_plural === true) return false;
    const t = new Date(r.created_at).getTime();
    return t >= start && t <= end;
  });
}

/** Continue with unseen/once-missed words first, then incorrect words needed for the threshold. */
export function buildHomeworkPractice(words: Word[], reviews: HomeworkReview[], m: string, req: unknown, createdAt: string, dueAt: string, hwId?: string, coverage = true) {
  const valid = homeworkReviews(reviews, createdAt, dueAt, hwId, req);
  const session = hwSession(m, req);
  const needs = hwModeNeeds(m as HwMode, req);
  const candidates = session.dirs.flatMap((dir, i) => {
    const kinds = needs[i] ?? new Set([m]);
    return words.map((word) => ({ word, mode: session.mode, dir, state: homeworkWordState(word.id, kinds, valid) }));
  });
  const incomplete = coverage ? candidates.filter((x) => !x.state.covered) : [];
  return (incomplete.length ? incomplete : candidates.filter((x) => !x.state.correct)).slice(0, DAILY_GOAL)
    .map(({ word, mode, dir }) => ({ word, mode, dir }));
}

/** Saved rate → whole percent among 60/70/80/90/100 (accepts 0.7, "0.7" or 70). */
export function hwPercent(rate: unknown): number | null {
  let n = typeof rate === "string" ? Number(rate.replace(",", ".")) : typeof rate === "number" ? rate : NaN;
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n <= 1) n *= 100;
  const pct = Math.round(n / 10) * 10;
  return Math.min(100, Math.max(60, pct));
}
/** Words needed for a whole percent, in exact integer math (70 % of 10 = 7, of 3 = 3). */
export const hwNeed = (total: number, pct: number) => Math.ceil((total * pct) / 100);

/**
 * Homework is done when, between assignment and deadline, every required part reaches its rate
 * of the homework words answered correctly. With custom requirements each chosen mode counts on
 * its own; without them (older homework) the rule is 80 % at QCM level or above + 60 % in writing.
 */
export function homeworkStatus(
  wordIds: string[],
  reviews: HomeworkReview[],
  createdAt: string,
  dueAt: string,
  requirements?: HwRequirements | null,
  hwId?: string,
  coverage = true, // false = older homework: success thresholds only (rule before 1x/2x coverage)
  availableWordIds?: readonly string[],
): { done: boolean; late: boolean; total: number; parts: HwPart[] } {
  if (availableWordIds !== undefined) {
    const historical = homeworkStatus(wordIds, reviews, createdAt, dueAt, requirements, hwId, coverage);
    if (historical.done) return historical;
    return homeworkStatus(homeworkWordIds(wordIds, availableWordIds), reviews, createdAt, dueAt, requirements, hwId, coverage);
  }
  const ids = new Set(wordIds);
  const valid = homeworkReviews(reviews, createdAt, dueAt, hwId, requirements);
  // Each checked mode keeps its own threshold and counts only its own correct answers.
  const custom = HW_MODES.flatMap((m) => {
    const pct = requirements ? hwPercent(requirements[m.id]) : null;
    if (pct == null) return [];
    const dir = m.id === "choice" ? qcmDirectionOf(requirements) : "mixed";
    const label = dir === "mixed" ? m.label : `QCM (${QCM_DIRECTIONS.find((d) => d.id === dir)?.label ?? dir})`;
    return [{ key: m.id, label, pct, needs: hwModeNeeds(m.id, requirements) }];
  });
  const groups = custom.length ? custom : [
    { key: "qcm", label: "QCM", pct: HW_QCM_RATE * 100, needs: [QCM_OR_ABOVE] },
    { key: "writing", label: "Écriture", pct: HW_WRITING_RATE * 100, needs: [WRITING] },
  ];
  const total = ids.size;
  const parts: HwPart[] = groups.map((g) => {
    const states = [...ids].map((id) => g.needs.map((n) => homeworkWordState(id, n, valid)));
    const directions: HwDirectionProgress[] = g.key === "choice" && g.needs.length === 2
      ? ([{ key: "de_fr", label: "Allemand → Français" }, { key: "fr_de", label: "Français → Allemand" }] as const).map((dir, i) => ({
        ...dir, total,
        got: states.filter((s) => s[i]?.correct).length,
        covered: states.filter((s) => s[i]?.covered).length,
      })) : [];
    return { key: g.key, label: g.label, rate: g.pct / 100, got: states.filter((s) => s.every((x) => x.correct)).length,
      need: hwNeed(total, g.pct), ...(coverage ? { covered: states.filter((s) => s.every((x) => x.covered)).length, total } : {}),
      ...(directions.length ? { directions } : {}) };
  });
  const done = total > 0 && nextHomeworkMode(parts) === null;
  // Done late: finished with answers given after the deadline.
  const end = new Date(dueAt).getTime();
  const late = done && valid.some((r) => ids.has(r.word_id) && new Date(r.created_at).getTime() > end);
  return { done, late, total, parts };
}

/** Streak: consecutive days (ending today or yesterday) with at least `goal` answers. */
export function computeStreak(dates: string[], now: Date, goal = DAILY_GOAL): { days: number; today: boolean } {
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const count = new Map<string, number>();
  for (const s of dates) { const k = key(new Date(s)); count.set(k, (count.get(k) ?? 0) + 1); }
  const ok = (d: Date) => (count.get(key(d)) ?? 0) >= goal;
  const d = new Date(now);
  const today = ok(d);
  if (!today) d.setDate(d.getDate() - 1);
  let days = 0;
  while (ok(d)) { days++; d.setDate(d.getDate() - 1); }
  return { days, today };
}

/** Speech transcripts: drop punctuation, then the article is required like in writing. */
export function cleanSpoken(t: string): string {
  return t.replace(/[.,!?;:"«»„“”']/g, " ").replace(/\s+/g, " ").trim();
}
export function isSpokenCorrect(transcripts: string[], expected: string): boolean {
  // Same tolerance as writing: plural hints and dots under letters are not needed.
  return transcripts.some((t) => isWrittenCorrect(cleanSpoken(t), expected));
}

/** Paper quiz: a stable random pick (same seed → same words for the student sheet and the answer key). */
export function pickQuizWords<T>(words: T[], count: number, seed: number): T[] {
  let s = Math.floor(seed * 2 ** 31) || 1;
  const rng = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  return shuffle(words, rng).slice(0, count);
}

/** Homework export for spreadsheets (French Excel: ";" separator). */
export function homeworkCsv(title: string, due: string, late: boolean, rows: { name: string; done: boolean; total: number; parts: HwPart[]; seconds?: number }[]): string {
  // Neutralise spreadsheet formulas (=, +, -, @, tab, CR) planted in names.
  const safe = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
  const q = (v: string | number) => (typeof v === "number" ? String(v) : `"${safe(v).replace(/"/g, '""')}"`);
  // One column per chosen exercise: the student's real score (% of the homework words), threshold in the header.
  const heads = (rows[0]?.parts ?? []).map((p) => `${p.label} (seuil ${Math.round(p.rate * 100)} %)`);
  const lines = [["Élève", "Statut", "Mots du devoir", ...heads, "Temps passé (min)", "Liste", "Date limite"].map(q).join(";")];
  for (const r of rows) {
    const scores = r.parts.map((p) => `${r.total ? Math.round((p.got / r.total) * 100) : 0} % (${p.got}/${r.total})`);
    lines.push([r.name, r.done ? "Fait" : late ? "Non fait" : "À faire", r.total, ...scores, Math.round((r.seconds ?? 0) / 60), title, due].map(q).join(";"));
  }
  return lines.join("\r\n");
}

/** Homework countdown badge: "urgent" under 24 h, "soon" under 3 days, "late" past due. */
export function dueCountdown(dueAt: string | number | Date, now: number = Date.now()): { label: string; level: "late" | "urgent" | "soon" | "ok" } {
  const ms = new Date(dueAt).getTime() - now;
  if (ms <= 0) return { label: "⌛ En retard", level: "late" };
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
  if (h < 1) return { label: `🚨 Plus que ${m} min`, level: "urgent" };
  if (h < 24) return { label: `🚨 Plus que ${h} h ${String(m).padStart(2, "0")}`, level: "urgent" };
  const d = Math.floor(h / 24), rh = h % 24;
  return { label: `${d < 3 ? "⚠️" : "⏳"} Reste ${d} j${rh ? ` ${rh} h` : ""}`, level: d < 3 ? "soon" : "ok" };
}

/** Exercise to open when the student clicks "Continuer mon devoir": the first one not yet validated. */
export function nextHomeworkMode(parts: { key: string; got: number; need: number; covered?: number; total?: number }[]): string | null {
  const p = parts.find((x) => x.got < x.need || (x.covered !== undefined && x.total !== undefined && x.covered < x.total));
  if (!p) return null;
  return p.key === "qcm" ? "choice" : p.key === "writing" ? "typing" : p.key;
}
/** Exercise to open for a homework mode: session mode + fixed direction (mixed QCM asks both). */
export function hwSession(m: string, req?: unknown): { mode: DailyMode; dirs: ("fr_de" | "de_fr" | undefined)[] } {
  const [base, a, b] = m.split("_");
  if ((base === "choice" || base === "listen") && a && b) return { mode: base, dirs: [`${a}_${b}` as "fr_de" | "de_fr"] };
  if (m === "choice") { const d = qcmDirectionOf(req); return { mode: "choice", dirs: d === "mixed" ? ["de_fr", "fr_de"] : [d] }; }
  return { mode: m as DailyMode, dirs: [undefined] };
}
