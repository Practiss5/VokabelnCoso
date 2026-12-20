import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/answers.functions", () => ({ submitAnswer: vi.fn() }));
import { answerSchema, validateAnswer } from "@/lib/answer-validation";
import { sendAnswer, flushAnswers, pendingCount } from "@/lib/answer-queue";

const a = { _word: "w1", _mode: "choice", _correct: true };
const down = () => vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
beforeEach(() => localStorage.clear());

describe("offline answer queue", () => {
  it("replays both plural fields unchanged after a network failure", async () => {
    const plural = { ...a, _mode: "typing", _noun_forms: ["das Haus", "¨-er"] as [string, string] };
    expect(await sendAnswer(plural, down(), "A")).toBe("queued");
    const ok = vi.fn().mockResolvedValue({ error: null });
    expect(await flushAnswers(ok, "A")).toBe(1);
    expect(ok).toHaveBeenCalledWith(plural);
  });
  it("replays legacy verb dictation and new guided answers with the same verdict", async () => {
    const word = { id: "11111111-1111-4111-8111-111111111111", german: "fahren, er fährt, ist gefahren", french: "aller" };
    const old = { _word: word.id, _mode: "typing", _given: "fahren er fährt ist gefahren", _correct: false };
    const guided = { ...old, _input_kind: "guided_verb" as const, _verb_forms: ["fahren", "fährt", "ist gefahren"] as [string, string, string] };
    await sendAnswer(old, down(), "A");
    await sendAnswer(guided, down(), "A");
    const saved: boolean[] = [];
    expect(await flushAnswers(async (args) => {
      saved.push(validateAnswer(word, answerSchema.parse(args)).correct);
      return { error: null };
    }, "A")).toBe(2);
    expect(saved).toEqual([true, true]);
    expect(pendingCount("A")).toBe(0);
  });
  it("keeps an answer locally when the Wi-Fi drops", async () => {
    expect(await sendAnswer(a, down(), "A")).toBe("queued");
    expect(pendingCount("A")).toBe(1);
  });
  it("re-sends kept answers once back online", async () => {
    await sendAnswer(a, down(), "A");
    const ok = vi.fn().mockResolvedValue({ error: null });
    expect(await flushAnswers(ok, "A")).toBe(1);
    expect(ok).toHaveBeenCalledWith(a);
    expect(pendingCount("A")).toBe(0);
  });
  it("does not keep answers the server refuses", async () => {
    const res = await sendAnswer(a, vi.fn().mockResolvedValue({ error: { message: "bad word" } }), "A");
    expect(res).toEqual({ error: "bad word" });
    expect(pendingCount("A")).toBe(0);
  });
  it("never sends student A's answers for student B", async () => {
    await sendAnswer(a, down(), "A");
    const ok = vi.fn().mockResolvedValue({ error: null });
    expect(await flushAnswers(ok, "B")).toBe(0);
    expect(ok).not.toHaveBeenCalled();
    expect(pendingCount("A")).toBe(1);
  });
  it("keeps answers when nobody is signed in", async () => {
    await sendAnswer(a, down(), "A");
    expect(await flushAnswers(vi.fn(), null)).toBe(0);
    expect(pendingCount("A")).toBe(1);
  });
  it("keeps answers on a session error", async () => {
    await sendAnswer(a, down(), "A");
    await flushAnswers(vi.fn().mockResolvedValue({ error: { message: "JWT expired" } }), "A");
    expect(pendingCount("A")).toBe(1);
  });
});
