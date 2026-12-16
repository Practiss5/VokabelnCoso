import { describe, expect, it } from "vitest";
import { computeStreak, homeworkCsv, homeworkStatus, pickQuizWords, qcmDirectionOf, qcmReverse } from "@/lib/vocab";

const C = "2026-10-20T08:00:00Z", D = "2026-10-23T18:00:00Z", T = "2026-10-21T10:00:00Z";
const ids = ["a", "b", "c", "d", "e"];
const r = (word_id: string, mode: string, correct = true, created_at = T) => ({ word_id, mode, correct, created_at });

describe("homeworkStatus", () => {
  it("is done with 80% at QCM level and 60% in writing", () => {
    // 4/5 QCM-or-above (choice + typing), 3/5 writing
    const s = homeworkStatus(ids, [r("a", "choice"), r("b", "typing"), r("c", "typing"), r("d", "context"), r("a", "typing", false), r("a", "typing", false), r("e", "typing", false), r("e", "typing", false)], C, D);
    expect(s.parts.map((p) => p.got)).toEqual([4, 3]);
    expect(s.done).toBe(true);
  });
  it("is not done with only 2/5 written words", () => {
    const s = homeworkStatus(ids, [r("a", "choice"), r("b", "choice"), r("c", "typing"), r("d", "typing")], C, D);
    expect(s.done).toBe(false);
  });
  it("ignores flashcards, wrong answers and answers outside the period", () => {
    const s = homeworkStatus(ids, [r("a", "flashcard"), r("b", "typing", false), r("c", "typing", true, "2026-10-24T10:00:00Z")], C, D);
    expect(s.parts[0]?.got).toBe(0);
  });
  const ten = Array.from({ length: 10 }, (_, i) => `w${i}`);
  const ok = (n: number, mode: string) => [...ten.slice(0, n).map((w) => r(w, mode)), ...ten.slice(n).flatMap((w) => [r(w, mode, false), r(w, mode, false)])];
  it("custom: 70 % in QCM means 7 words out of 10", () => {
    expect(homeworkStatus(ten, ok(7, "choice"), C, D, { choice: 0.7 }).done).toBe(true);
    expect(homeworkStatus(ten, ok(6, "choice"), C, D, { choice: 0.7 }).done).toBe(false);
  });
  it("custom: every chosen mode must reach its own rate", () => {
    const req = { choice: 0.8, speaking: 1 };
    expect(homeworkStatus(ten, [...ok(8, "choice"), ...ok(9, "speaking")], C, D, req).done).toBe(false);
    expect(homeworkStatus(ten, [...ok(8, "choice"), ...ok(10, "speaking")], C, D, req).done).toBe(true);
  });
  it("custom: a mode only counts its own answers and flashcards can be required", () => {
    expect(homeworkStatus(ten, ok(10, "typing"), C, D, { choice: 0.6 }).done).toBe(false);
    expect(homeworkStatus(ten, ok(6, "flashcard"), C, D, { flashcard: 0.6 }).done).toBe(true);
  });
  it("custom: each threshold gives the exact number of words", () => {
    const need = (n: number, rate: number) => homeworkStatus(Array.from({ length: n }, (_, i) => `x${i}`), [], C, D, { typing: rate }).parts[0]?.need;
    expect([0.6, 0.7, 0.8, 0.9, 1].map((r) => need(10, r))).toEqual([6, 7, 8, 9, 10]);
    expect([0.6, 0.7, 0.8, 0.9, 1].map((r) => need(3, r))).toEqual([2, 3, 3, 3, 3]);
    expect([0.6, 0.7, 0.8, 0.9, 1].map((r) => need(7, r))).toEqual([5, 5, 6, 7, 7]);
  });
  it("custom: two modes with different thresholds are checked separately", () => {
    const s = homeworkStatus(ten, [...ok(6, "choice"), ...ok(9, "typing")], C, D, { choice: 0.6, typing: 1 });
    expect(s.parts.map((p) => [p.key, p.got, p.need])).toEqual([["choice", 6, 6], ["typing", 9, 10]]);
    expect(s.done).toBe(false);
  });
  it("custom: thresholds saved as text or percent still work", () => {
    expect(homeworkStatus(ten, ok(9, "choice"), C, D, { choice: "0.9" as unknown as number }).parts[0]?.need).toBe(9);
    expect(homeworkStatus(ten, ok(8, "choice"), C, D, { choice: 80 }).done).toBe(true);
  });
  it("custom: only the selected words count", () => {
    expect(homeworkStatus(["w0", "w1"], ok(2, "choice"), C, D, { choice: 1 }).done).toBe(true);
  });
});

describe("computeStreak", () => {
  const day = (d: number, n: number) => Array(n).fill(`2026-10-${d}T10:00:00`);
  it("counts consecutive days with at least 20 answers", () => {
    expect(computeStreak([...day(21, 20), ...day(22, 25), ...day(23, 20)], new Date("2026-10-23T12:00:00"))).toEqual({ days: 3, today: true });
  });
  it("keeps yesterday's streak alive and breaks on a gap", () => {
    expect(computeStreak([...day(20, 20), ...day(22, 20)], new Date("2026-10-23T12:00:00"))).toEqual({ days: 1, today: false });
  });
  it("does not count a day below 20 answers", () => {
    expect(computeStreak(day(23, 19), new Date("2026-10-23T12:00:00")).days).toBe(0);
  });
});

describe("paper quiz & export", () => {
  it("picks the same 12 words for the same seed", () => {
    const w = Array.from({ length: 20 }, (_, i) => i);
    expect(pickQuizWords(w, 12, 0.42)).toEqual(pickQuizWords(w, 12, 0.42));
    expect(pickQuizWords(w, 12, 0.42)).toHaveLength(12);
  });
  it("exports one line per student with the status", () => {
    const csv = homeworkCsv("Haus", "23/10/2026", false, [{ name: "Léa", done: true, total: 5, parts: [{ key: "qcm", label: "QCM", rate: 0.8, got: 4, need: 4 }, { key: "writing", label: "Écriture", rate: 0.6, got: 3, need: 3 }] }]);
    expect(csv.split("\r\n")[0]).toBe('"Élève";"Statut";"Mots du devoir";"QCM (seuil 80 %)";"Écriture (seuil 60 %)";"Temps passé (min)";"Liste";"Date limite"');
    expect(csv.split("\r\n")[1]).toBe('"Léa";"Fait";5;"80 % (4/5)";"60 % (3/5)";0;"Haus";"23/10/2026"');
  });
  it("says 'À faire' before the deadline and 'Non fait' after it", () => {
    const row = { name: "Tom", done: false, total: 5, parts: [{ key: "choice", label: "QCM", rate: 0.7, got: 1, need: 4 }] };
    expect(homeworkCsv("Haus", "x", false, [row]).split("\r\n")[1]).toContain('"À faire"');
    expect(homeworkCsv("Haus", "x", true, [row]).split("\r\n")[1]).toContain('"Non fait"');
  });
});

import { dueCountdown } from "@/lib/vocab";
describe("dueCountdown", () => {
  const now = Date.UTC(2026, 9, 25, 12, 0);
  it("is late once past", () => expect(dueCountdown(now - 1000, now).level).toBe("late"));
  it("is urgent under 24 h", () => expect(dueCountdown(now + 5 * 3600000 + 30 * 60000, now)).toEqual({ label: "🚨 Plus que 5 h 30", level: "urgent" }));
  it("is soon under 3 days", () => expect(dueCountdown(now + 2 * 86400000 + 4 * 3600000, now)).toEqual({ label: "⚠️ Reste 2 j 4 h", level: "soon" }));
  it("is ok from 3 days", () => expect(dueCountdown(now + 3 * 86400000, now).level).toBe("ok"));
});

import { dupPayload } from "@/components/Homework";
describe("duplicate keeps thresholds", () => {
  const h = { list_id: "L", instructions: "p. 12", word_ids: ["a"], requirements: { choice: 0.9, typing: 0.7, speaking: 1 } };
  it("copies the exact thresholds", () => expect(dupPayload(h, "T", "C2", "x").requirements).toEqual({ choice: 0.9, typing: 0.7, speaking: 1 }));
  it("keeps old homework on the old rule", () => expect(dupPayload({ ...h, requirements: null }, "T", "C2", "x").requirements).toBeNull());
  it("targets the new class with the same words", () => expect(dupPayload(h, "T", "C2", "x")).toMatchObject({ class_id: "C2", word_ids: ["a"], list_id: "L" }));
});

import { nextHomeworkMode } from "@/lib/vocab";
describe("nextHomeworkMode", () => {
  it("opens the first exercise not yet validated", () => {
    expect(nextHomeworkMode([{ key: "choice", got: 7, need: 7 }, { key: "typing", got: 2, need: 7 }])).toBe("typing");
  });
  it("maps the old rule to QCM then Écriture, and returns null when done", () => {
    expect(nextHomeworkMode([{ key: "qcm", got: 0, need: 8 }, { key: "writing", got: 0, need: 6 }])).toBe("choice");
    expect(nextHomeworkMode([{ key: "choice", got: 7, need: 7 }])).toBeNull();
  });
});

import { formatDuration, isActiveSecond } from "@/lib/study-time";
import { homeworkCsv as csvT } from "@/lib/vocab";
describe("temps passé sur un devoir", () => {
  it("pause après 60 s sans action ou onglet caché", () => {
    expect(isActiveSecond(true, 0, 60_000)).toBe(true);
    expect(isActiveSecond(true, 0, 61_000)).toBe(false);
    expect(isActiveSecond(false, 0, 1_000)).toBe(false);
  });
  it("affiche les minutes", () => {
    expect(formatDuration(0)).toBe("—");
    expect(formatDuration(840)).toBe("14 min");
  });
  it("colonne Temps passé dans l'export", () => {
    const c = csvT("L", "1.1", false, [{ name: "A", done: true, total: 1, parts: [], seconds: 840 }]);
    expect(c).toContain("Temps passé (min)");
    expect(c.split("\r\n")[1]).toContain(";14;");
  });
});

describe("QCM direction", () => {
  it("defaults to mixed for old homework", () => expect(qcmDirectionOf({ choice: 0.7 })).toBe("mixed"));
  it("French → German always reverses", () => expect(qcmReverse("fr_de", () => 0.9)).toBe(true));
  it("German → French never reverses", () => expect(qcmReverse("de_fr", () => 0.1)).toBe(false));
  it("duplicate keeps the direction", () => expect(dupPayload({ list_id: "L", instructions: "", word_ids: null, requirements: { choice: 0.7, choice_dir: "de_fr" } }, "T", "C", "x").requirements?.choice_dir).toBe("de_fr"));
});

describe("QCM directions in homework", () => {
  const C2 = "2026-10-20T08:00:00Z", D2 = "2026-10-23T18:00:00Z", T2 = "2026-10-21T10:00:00Z";
  const a = (word_id: string, mode: string) => ({ word_id, mode, correct: true, created_at: T2 });
  it("mixed QCM needs both directions for a word", () => {
    expect(homeworkStatus(["a"], [a("a", "choice_de_fr")], C2, D2, { choice: 1 }).done).toBe(false);
    expect(homeworkStatus(["a"], [a("a", "choice_de_fr"), a("a", "choice_fr_de")], C2, D2, { choice: 1 }).done).toBe(true);
  });
  it("old plain QCM answers still count", () => expect(homeworkStatus(["a"], [a("a", "choice")], C2, D2, { choice: 1 }).done).toBe(true));
  it("separate direction only counts its own answers", () => {
    expect(homeworkStatus(["a"], [a("a", "choice_fr_de")], C2, D2, { choice_de_fr: 1 }).done).toBe(false);
    expect(homeworkStatus(["a"], [a("a", "listen_fr_de")], C2, D2, { listen_fr_de: 1 }).done).toBe(true);
  });
});

import { homeworkTargets } from "@/lib/vocab";
describe("individual homework", () => {
  const cls = [{ id: "a" }, { id: "b" }, { id: "c" }];
  it("goes to the whole class when no student is chosen", () => expect(homeworkTargets(cls, null)).toEqual(cls));
  it("goes only to the chosen students", () => expect(homeworkTargets(cls, ["b"])).toEqual([{ id: "b" }]));
  it("ignores chosen students who left the class", () => expect(homeworkTargets(cls, ["c", "gone"])).toEqual([{ id: "c" }]));
  it("a duplicate goes back to the whole class", () =>
    expect(dupPayload({ list_id: "L", instructions: "", word_ids: ["a"], requirements: null, student_ids: ["b"] } as Parameters<typeof dupPayload>[0], "T", "C2", "x")).not.toHaveProperty("student_ids"));
});

import { classHomeworkRows } from "@/components/Homework";
describe("homework for several classes", () => {
  const base = { teacher_id: "T", list_id: "L", instructions: "", word_ids: ["a"], requirements: { typing: 0.7 } };
  it("gives each class its own deadline", () => {
    const rows = classHomeworkRows(base, { classId: "C1", due: "2030-01-07T10:00", studentIds: null }, new Map([["C2", "2030-01-08T14:00"]]));
    expect(rows?.map((r) => [r.class_id, r.due_at])).toEqual([["C1", new Date("2030-01-07T10:00").toISOString()], ["C2", new Date("2030-01-08T14:00").toISOString()]]);
    expect(rows?.every((r) => r.word_ids === base.word_ids && r.requirements === base.requirements)).toBe(true);
  });
  it("refuses a ticked class without a date", () =>
    expect(classHomeworkRows(base, { classId: "C1", due: "2030-01-07T10:00", studentIds: null }, new Map([["C2", ""]]))).toBeNull());
  it("limits chosen students to the current class only", () => {
    const rows = classHomeworkRows(base, { classId: "C1", due: "2030-01-07T10:00", studentIds: ["s1"] }, new Map([["C2", "2030-01-08T14:00"]]));
    expect(rows?.[0]).toMatchObject({ student_ids: ["s1"] });
    expect(rows?.[1]?.student_ids).toBeNull();
  });
});
