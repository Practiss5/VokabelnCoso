import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ save: vi.fn(), from: vi.fn(), validate: undefined as undefined | ((raw: unknown) => unknown) }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const builder = { middleware: () => builder, inputValidator: (fn: (raw: unknown) => unknown) => { mocks.validate = fn; return builder; }, handler: (fn: unknown) => fn };
  return builder;
} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: mocks.save, from: mocks.from } }));
import { submitAnswer } from "@/lib/answers.functions";

const word = { id: "word", list_id: "list", german: "das Haus", french: "la maison", example_de: null };
const run = submitAnswer as unknown as (args: { data: object; context: object }) => Promise<unknown>;
function context(homework: object | null = null) {
  return { userId: "student", supabase: {
    rpc: vi.fn(async () => ({ data: true })),
    from: vi.fn((table: string) => {
      // The homework is read only to learn whether it asks for the plural; it never rejects the answer.
      if (table === "homeworks") return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: homework }) }) }) };
      if (table !== "words") throw new Error("Unexpected table read");
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: word }) }) }) };
    }),
  } };
}
beforeEach(() => { vi.clearAllMocks(); mocks.save.mockResolvedValue({ error: null }); });
describe("homework answer saving", () => {
  it("upgrades a legacy queued dictation at the real validation boundary before recording it", async () => {
    const data = mocks.validate!({ _word: "11111111-1111-4111-8111-111111111111", _mode: "dictation", _given: "das Haus", _error: null, _homework: null, _correct: false });
    expect(await run({ data: data as object, context: context() })).toEqual({ error: null });
    expect(mocks.save).toHaveBeenCalledWith("record_verified_answer", expect.objectContaining({ _mode: "typing", _correct: true, _given: "das Haus" }));
  });
  it("distinguishes unavailable data from a definitive access refusal", async () => {
    const temporary = context();
    temporary.supabase.rpc = vi.fn(async () => ({ data: null, error: { message: "unavailable" } })) as never;
    expect(await run({ data: { _word: "word", _mode: "typing" }, context: temporary })).toMatchObject({ error: { refused: false } });
    const denied = context();
    denied.supabase.rpc = vi.fn(async () => ({ data: false })) as never;
    expect(await run({ data: { _word: "word", _mode: "typing" }, context: denied })).toMatchObject({ error: { refused: true } });
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("keeps a failed save retryable", async () => {
    mocks.save.mockResolvedValue({ error: { message: "unavailable" } });
    expect(await run({ data: { _word: "word", _mode: "typing", _given: "das Haus" }, context: context() })).toMatchObject({ error: { refused: false } });
  });
  it("saves an out-of-selection answer without pre-rejecting it; RPC decides the tag", async () => {
    const result = await run({ data: { _word: "word", _mode: "typing", _given: "das Haus", _homework: "partial-homework" }, context: context() });
    expect(result).toEqual({ error: null });
    expect(mocks.save).toHaveBeenCalledExactlyOnceWith("record_verified_answer", {
      _student: "student", _word: "word", _mode: "typing", _correct: true, _given: "das Haus", _homework: "partial-homework",
    });
  });
  it("passes a late homework directly in the same save and never retags an older answer", async () => {
    await run({ data: { _word: "word", _mode: "typing", _given: "das Haus", _homework: "late-homework" }, context: context() });
    expect(mocks.save.mock.calls[0]?.[1]._homework).toBe("late-homework");
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it.each([
    ["guided_verb", ["fahren", "fährt", "ist gefahren"], "wrong", true],
    ["guided_verb", ["fahren er fährt ist gefahren", "", ""], "fahren er fährt ist gefahren", false],
    ["dictation", undefined, "fahren, fährt, ist gefahren", true],
    ["dictation", undefined, "fahren er fährt", false],
  ] as const)("records the verified %s verdict, not the claimed correctness", async (kind, fields, given, correct) => {
    const ctx = context();
    ctx.supabase.from = vi.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { ...word, german: "fahren, er fährt, ist gefahren" } }) }) }) })) as never;
    await run({ data: { _word: "word", _mode: "typing", _input_kind: kind, ...(fields ? { _verb_forms: fields } : {}), _given: given, _correct: !correct }, context: ctx });
    expect(mocks.save).toHaveBeenCalledWith("record_verified_answer", expect.objectContaining({ _mode: "typing", _correct: correct }));
  });
  it("requires the plural only when the homework asks for it and selects the word", async () => {
    const plural = { list_id: "list", word_ids: ["word"], requirements: { typing: 0.6, require_plural: true }, archived_at: null };
    const pluralWord = { ...word, german: "das Haus, ”-er" };
    const ctx = context(plural);
    ctx.supabase.from = vi.fn((table: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === "homeworks" ? plural : pluralWord }) }) }) })) as never;
    await run({ data: { _word: "word", _mode: "typing", _given: "das Haus, -er", _noun_forms: ["das Haus", "xx"], _homework: "hw" }, context: ctx });
    expect(mocks.save.mock.calls[0]?.[1]._correct).toBe(false);
    await run({ data: { _word: "word", _mode: "typing", _given: "das Haus, -er", _noun_forms: ["das Haus", "-er"], _homework: "hw" }, context: ctx });
    expect(mocks.save.mock.calls[1]?.[1]._correct).toBe(true);
  });
});