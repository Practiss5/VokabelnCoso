import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ save: vi.fn(), from: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const builder = { middleware: () => builder, inputValidator: () => builder, handler: (fn: unknown) => fn };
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