import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/answers.functions", () => ({ submitAnswer: vi.fn() }));
import { answerSchema, validateAnswer } from "@/lib/answer-validation";
import { sendAnswer, flushAnswers, pendingCount, unsentCount, retryUnsent, QUEUE_KEY } from "@/lib/answer-queue";
import { ANSWER_FORMAT, upgradeAnswerPayload } from "@/lib/answer-validation";

const a = { _word: "w1", _mode: "choice", _correct: true };
const down = () => vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
beforeEach(() => localStorage.clear());

describe("offline answer queue", () => {
  it("replays both plural fields unchanged after a network failure", async () => {
    const plural = { ...a, _mode: "typing", _noun_forms: ["das Haus", "¨-er"] as [string, string] };
    expect(await sendAnswer(plural, down(), "A")).toBe("queued");
    const ok = vi.fn().mockResolvedValue({ error: null });
    expect(await flushAnswers(ok, "A")).toBe(1);
    expect(ok).toHaveBeenCalledWith({ ...plural, _v: ANSWER_FORMAT });
  });
  it("replays legacy verb dictation and new guided answers with the same verdict", async () => {
    const word = { id: "11111111-1111-4111-8111-111111111111", german: "fahren, er fährt, ist gefahren", french: "aller" };
    const old = { _word: word.id, _mode: "typing", _given: "fahren er fährt ist gefahren", _correct: false };
    const guided = { ...old, _input_kind: "guided_verb" as const, _verb_forms: ["fahren", "fährt", "ist gefahren"] as [string, string, string] };
    await sendAnswer(old, down(), "A");
    await sendAnswer(guided, down(), "A");
    const saved: boolean[] = [];
    expect(await flushAnswers(async (args) => {
      saved.push(validateAnswer(word, answerSchema.parse(upgradeAnswerPayload(args))).correct);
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
    expect(ok).toHaveBeenCalledWith({ ...a, _v: ANSWER_FORMAT });
    expect(pendingCount("A")).toBe(0);
  });
  it("does not keep answers the server refuses", async () => {
    const res = await sendAnswer(a, vi.fn().mockResolvedValue({ error: { message: "bad word", refused: true } }), "A");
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
  it("keeps an answer the server could not save, instead of losing it", async () => {
    const busy = vi.fn().mockResolvedValue({ error: { message: "Réponse non enregistrée. Réessaie.", refused: false } });
    expect(await sendAnswer(a, busy, "A")).toBe("queued");
    await flushAnswers(busy, "A");
    expect(pendingCount("A")).toBe(1);
    expect(await flushAnswers(vi.fn().mockResolvedValue({ error: null }), "A")).toBe(1);
    expect(pendingCount("A")).toBe(0);
  });
  it("keeps an answer when the app was updated under an open tab", async () => {
    const outdated = vi.fn().mockRejectedValue(new Error("Server function info not found"));
    expect(await sendAnswer(a, outdated, "A")).toBe("queued");
    expect(pendingCount("A")).toBe(1);
  });
  it("sends answers kept by the previous version of the app", async () => {
    const old = { _word: "11111111-1111-4111-8111-111111111111", _mode: "dictation", _given: "die Stadt", _correct: true, _error: null };
    localStorage.setItem(`${QUEUE_KEY}:A`, JSON.stringify([old]));
    expect(pendingCount("A")).toBe(1);
    const seen: unknown[] = [];
    expect(await flushAnswers(async (args) => { seen.push(answerSchema.parse(upgradeAnswerPayload(args))); return { error: null }; }, "A")).toBe(1);
    expect(seen).toEqual([{ _v: 1, _word: old._word, _mode: "typing", _input_kind: "dictation", _given: "die Stadt", _correct: true }]);
  });
  it("sets a repeatedly failing answer aside without blocking or deleting it, and retries it after a reload", async () => {
    const bad = { ...a, _word: "bad" };
    await sendAnswer(bad, down(), "A");
    await sendAnswer(a, down(), "A");
    const rpc = vi.fn(async (args: { _word: string }) => args._word === "bad" ? { error: { message: "invalid input" } } : { error: null });
    for (let i = 0; i < 7; i++) expect(await flushAnswers(rpc, "A")).toBe(0);
    expect(pendingCount("A")).toBe(2);
    expect(await flushAnswers(rpc, "A")).toBe(1);
    expect(pendingCount("A")).toBe(0);
    expect(unsentCount("A")).toBe(1);
    expect(retryUnsent("A")).toBe(1);
    expect(unsentCount("A")).toBe(0);
    expect(await flushAnswers(vi.fn().mockResolvedValue({ error: null }), "A")).toBe(1);
  });
  it("does not lose an answer given while kept answers are being sent", async () => {
    await sendAnswer(a, down(), "A");
    const rpc = vi.fn(async () => { localStorage.setItem(`${QUEUE_KEY}:A`, JSON.stringify([...JSON.parse(localStorage.getItem(`${QUEUE_KEY}:A`)!), { ...a, _word: "late" }])); return { error: null }; });
    rpc.mockImplementationOnce(rpc.getMockImplementation()!).mockResolvedValue({ error: null });
    expect(await flushAnswers(rpc, "A")).toBe(2);
    expect(rpc).toHaveBeenLastCalledWith(expect.objectContaining({ _word: "late" }));
  });
  it("does not expire or cap unsaved answers after an update", () => {
    const entries = Array.from({ length: 501 }, () => ({ v: 1, at: 1, tries: 8, args: a }));
    localStorage.setItem("vokabeln:unsent-answers:A", JSON.stringify(entries));
    expect(retryUnsent("A")).toBe(501);
    expect(pendingCount("A")).toBe(501);
  });
  it("reports when the device cannot keep an answer, without claiming it is queued", async () => {
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("QuotaExceededError"); });
    try { expect(await sendAnswer(a, down(), "A")).toMatchObject({ error: expect.stringContaining("ne peut pas garder") }); }
    finally { set.mockRestore(); }
  });
  it("distinguishes an empty queue from a rejected replay: the answer stays reported as unsaved", async () => {
    await sendAnswer(a, down(), "A");
    expect(await flushAnswers(vi.fn().mockResolvedValue({ error: { message: "Mot indisponible.", refused: true } }), "A")).toBe(0);
    expect(pendingCount("A")).toBe(0);
    expect(unsentCount("A")).toBe(1);
  });
});

