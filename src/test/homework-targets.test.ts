import { describe, expect, it } from "vitest";
import { homeworkTargets, homeworksForStudent, isHomeworkRecipient } from "@/lib/homework-targets";
import { studentHomeworkReport } from "@/lib/report";
import { classHomeworkRows, dupPayload, myHomeworksQuery } from "@/components/Homework";
import { vi } from "vitest";

const mocks = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => {
  const q = { select: () => q, eq: () => q, is: () => q, gte: () => q, order: () => Promise.resolve({ data: mocks.rows }) };
  return q;
} } }));
vi.mock("@/lib/fetch-all", () => ({ fetchAllReviews: async () => [] }));

const students = [{ id: "a" }, { id: "b" }, { id: "c" }];
const shared = { id: "all", student_ids: null };
const individual = { id: "one", student_ids: ["a"] };
const other = { id: "other", student_ids: ["b"] };

describe("shared homework recipients", () => {
  it("NULL means the whole class, including new class members", () => {
    expect(homeworkTargets(students, null)).toEqual(students);
    expect(isHomeworkRecipient("c", null)).toBe(true);
  });
  it("selected students appear both in the teacher table and the student's homework", () => {
    expect(homeworkTargets(students, ["a", "c"])).toEqual([students[0], students[2]]);
    expect(homeworksForStudent([shared, individual, other], "a")).toEqual([shared, individual]);
    expect(homeworksForStudent([shared, individual, other], "b")).toEqual([shared, other]);
  });
  it("an explicit empty selection never means the whole class", () => {
    expect(homeworkTargets(students, [])).toEqual([]);
    expect(isHomeworkRecipient("a", [])).toBe(false);
  });
  it("missing legacy selection is whole class; a missing student is never a recipient", () => {
    expect(homeworkTargets(students, undefined)).toEqual(students);
    expect(isHomeworkRecipient("", null)).toBe(false);
  });
  it("does not bring departed or unknown students into the current class table", () => {
    expect(homeworkTargets(students, ["departed", "a", "a"])).toEqual([students[0]]);
  });
  it("parent report counts only assigned homework and its time, retaining past completions", () => {
    const base = { created_at: "2030-01-01T00:00:00Z", due_at: "2030-02-01T00:00:00Z", list_id: "L", word_ids: ["w"], requirements: { choice: 0.7 } };
    const hws = [shared, individual, other].map((h) => ({ ...base, ...h }));
    const reviews = [shared, individual].map((h) => ({ word_id: "w", mode: "choice", correct: true, created_at: "2030-01-02T00:00:00Z", homework_id: h.id }));
    const report = studentHomeworkReport("a", hws, new Map(), reviews, new Map([["all", 60], ["one", 120], ["other", 900]]));
    expect(report.rows.map((r) => r.id)).toEqual(["all", "one"]);
    expect(report.count).toBe(2);
    expect(report.done).toBe(2);
    expect(report.totalSeconds).toBe(180);
    expect(report.avgSeconds).toBe(90);
    const nonRecipient = studentHomeworkReport("c", hws, new Map(), [], new Map([["other", 900]]));
    expect(nonRecipient.count).toBe(1);
    expect(nonRecipient.totalSeconds).toBe(0);
  });
  it("student query excludes unassigned homework even if a cached or mocked response contains it", async () => {
    const base = { list_id: "L", instructions: "", due_at: "2030-02-01T00:00:00Z", created_at: "2030-01-01T00:00:00Z", word_ids: ["w"], requirements: { choice: 0.7 }, vocab_lists: { title: "L", words: [{ id: "w" }] } };
    mocks.rows = [shared, individual, other].map((h) => ({ ...base, ...h }));
    const result = await myHomeworksQuery("a", "class").queryFn();
    expect(result.map((r) => r.h.id)).toEqual(["all", "one"]);
  });
  it("multi-class homework keeps the current selection, but other classes receive the whole class copy", () => {
    const rows = classHomeworkRows({ list_id: "L" }, { classId: "C1", due: "2030-01-07T10:00", studentIds: ["a"] }, new Map([["C2", "2030-01-08T10:00"]]));
    expect(rows?.[0]?.student_ids).toEqual(["a"]);
    expect(rows?.[1]?.student_ids).toBeNull();
    const copied = dupPayload({ list_id: "L", instructions: "", word_ids: ["w"], requirements: null }, "T", "C2", "2030-01-08");
    expect(isHomeworkRecipient("b", (copied as typeof copied & { student_ids?: string[] }).student_ids)).toBe(true);
  });
});
