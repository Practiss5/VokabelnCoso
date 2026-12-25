import { describe, expect, it } from "vitest";
import { homeworkWordIds } from "@/lib/homework-words";
import { homeworkStatus, buildHomeworkPractice } from "@/lib/vocab";
import { studentReport } from "@/lib/report";
import { fetchReviewHistory } from "@/lib/review-history";

const created = "2026-01-01T00:00:00Z", due = "2026-02-01T00:00:00Z";
const answer = (word_id: string, correct = true, at = "2026-01-02T00:00:00Z") => ({ word_id, correct, mode: "typing", created_at: at, homework_id: "hw" });
const hw = { id: "hw", list_id: "L", created_at: created, due_at: due, word_ids: ["a", "b", "c", "d"], requirements: { typing: 0.7 } };

describe("homework after a word disappears", () => {
  it("keeps only frozen words that still exist, never words added later", () => {
    expect(homeworkWordIds(["a", "removed", "b"], ["b", "new", "a"])).toEqual(["b", "a"]);
    expect(homeworkWordIds(null, ["a", "b"])).toEqual(["a", "b"]);
  });
  it("parent report and homework agree for a partially finished assignment with a missing word", () => {
    const reviews = [answer("b")];
    const h = { ...hw, word_ids: ["removed", "b"], requirements: { typing: 1 } };
    const status = homeworkStatus(h.word_ids, reviews, created, due, h.requirements, h.id, true, ["b", "new"]);
    const report = studentReport([h], new Map([["L", ["b", "new"]]]), reviews, new Map());
    expect(status).toMatchObject({ total: 1, done: true });
    expect(report.rows[0]?.done).toBe(status.done);
  });
  it("a completed assignment stays complete even if removing a successful word would lower the score", () => {
    const live = [answer("b"), answer("c"), answer("d", false), answer("d", false)];
    const preserved = [answer("a")];
    expect(homeworkStatus(["b", "c", "d"], live, created, due, hw.requirements, "hw").done).toBe(false);
    const history = [...live, ...preserved];
    const status = homeworkStatus(hw.word_ids, history, created, due, hw.requirements, "hw", true, ["b", "c", "d"]);
    const report = studentReport([hw], new Map([["L", ["b", "c", "d"]]]), history, new Map());
    expect(status).toMatchObject({ done: true, total: 4 });
    expect(report.done).toBe(1);
  });
  it("late completion remains late when its successful word is removed", () => {
    const history = [answer("a", true, "2026-02-02T00:00:00Z"), answer("b"), answer("c"), answer("d", false), answer("d", false)];
    const status = homeworkStatus(hw.word_ids, history, created, due, hw.requirements, "hw", true, ["b", "c", "d"]);
    expect(status).toMatchObject({ done: true, late: true });
    expect(homeworkStatus(hw.word_ids, history.filter((r) => r.created_at <= due), created, due, hw.requirements, "hw", true, ["b", "c", "d"]).done).toBe(false);
  });
  it("does not turn an unfinished assignment into a historical completion", () => {
    const status = homeworkStatus(hw.word_ids, [answer("a"), answer("b")], created, due, hw.requirements, "hw", true, ["b", "c", "d", "new"]);
    expect(status).toMatchObject({ done: false, total: 3 });
    expect(status.parts[0]).toMatchObject({ got: 1, covered: 1, total: 3 });
    const available = homeworkWordIds(hw.word_ids, ["b", "c", "d", "new"]).map((id) => ({ id, german: id, french: id }));
    expect(buildHomeworkPractice(available, [answer("b")], "typing", hw.requirements, created, due, "hw").map((r) => r.word.id)).toEqual(["c", "d"]);
  });
  it("reads preserved answers as well as live ones; failed history reads are not mistaken for no answers", async () => {
    const rows = await fetchReviewHistory(async (table) => ({ data: table === "reviews" ? [answer("b")] : [answer("a")], error: null }));
    expect(rows.map((r) => r.word_id)).toEqual(["b", "a"]);
    await expect(fetchReviewHistory(async (table) => ({ data: [], error: table === "deleted_word_reviews" ? new Error("offline") : null }))).rejects.toThrow("offline");
  });
});
