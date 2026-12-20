import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReviewSession } from "@/components/ReviewSession";
import { answerSchema, validateAnswer } from "@/lib/answer-validation";

const mocks = vi.hoisted(() => ({ send: vi.fn(async (_input: unknown) => "ok" as const) }));
vi.mock("@/lib/answer-queue", () => ({ sendAnswer: mocks.send, startAnswerSync: vi.fn() }));
vi.mock("@/lib/study-time", () => ({ notifyAnswer: vi.fn() }));
vi.mock("@/components/GermanAudio", () => ({ GermanAudio: () => null }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("mixed homework session retries", () => {
  it("sends both noun fields and matches the server verdict for an opted-in homework", async () => {
    const word = { id: "11111111-1111-4111-8111-111111111111", german: "das Haus, ”-er", french: "la maison" };
    const homeworkId = "22222222-2222-4222-8222-222222222222";
    render(<QueryClientProvider client={new QueryClient()}><ReviewSession title="Pluriel" pool={[word]}
      items={[{ word, mode: "typing" }]} requirePlural homeworkId={homeworkId} onQuit={() => {}} /></QueryClientProvider>);
    fireEvent.change(screen.getByRole("textbox", { name: "Singulier" }), { target: { value: "das Haus" } });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Singulier" }), { key: "Enter" });
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Pluriel" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Pluriel" }), { target: { value: "¨-er" } });
    fireEvent.click(screen.getByRole("button", { name: "Valider" }));
    await waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(1));
    const input = answerSchema.parse(mocks.send.mock.calls[0]?.[0]);
    expect(input._noun_forms).toEqual(["das Haus", "¨-er"]);
    expect(input._homework).toBe(homeworkId);
    expect(validateAnswer(word, input, true).correct).toBe(true);
  });
  it("saves words outside the selected homework without assigning them to it", async () => {
    const word = { id: "outside", german: "das Haus", french: "la maison" };
    render(<QueryClientProvider client={new QueryClient()}><ReviewSession title="Test" pool={[word]}
      items={[{ word, mode: "typing" }]} homeworkId="partial" homeworkWords={["selected"]} onQuit={() => {}} /></QueryClientProvider>);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "das Haus" } });
    fireEvent.click(screen.getByRole("button", { name: "Valider" }));
    await waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(1));
    expect(mocks.send.mock.calls[0]?.[0]).toMatchObject({ _word: "outside", _correct: true });
    expect(mocks.send.mock.calls[0]?.[0]).not.toHaveProperty("_homework");
  });
  it("sends a comma-free dictation as a correct writing answer for the selected homework", async () => {
    const word = { id: "11111111-1111-4111-8111-111111111111", german: "fahren, er fährt, ist gefahren", french: "aller" };
    const homeworkId = "22222222-2222-4222-8222-222222222222";
    render(<QueryClientProvider client={new QueryClient()}><ReviewSession title="Dictée" pool={[word]}
      items={[{ word, mode: "dictation" }]} homeworkId={homeworkId} onQuit={() => {}} /></QueryClientProvider>);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "fahren er fährt ist gefahren" } });
    fireEvent.click(screen.getByRole("button", { name: "Valider" }));
    await waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(1));
    const input = answerSchema.parse(mocks.send.mock.calls[0]?.[0]);
    expect(input._mode).toBe("typing");
    expect(input._homework).toBe(homeworkId);
    expect(input._correct).toBe(true);
    expect(validateAnswer(word, input).correct).toBe(true);
  });
  it.each([
    ["guided", ["fahren", "fährt", "ist gefahren"], true],
    ["guided", ["fahren er fährt ist gefahren", "", ""], false],
    ["guided", ["fahren", "er fährt", "hat gefahren"], false],
    ["dictation", ["fahren, fährt, ist gefahren"], true],
    ["dictation", ["fahren er fährt ist gefahren"], true],
    ["dictation", ["fahren er fährt"], false],
    ["dictation", ["fahren ist gefahren er fährt"], false],
  ] as const)("keeps %s feedback and saved writing verdict identical: %j", async (kind, values, correct) => {
    const word = { id: "11111111-1111-4111-8111-111111111111", german: "fahren, er fährt, ist gefahren", french: "aller" };
    render(<QueryClientProvider client={new QueryClient()}><ReviewSession title="Verbes" pool={[word]}
      items={[{ word, mode: kind === "guided" ? "typing" : "dictation" }]} onQuit={() => {}} /></QueryClientProvider>);
    if (kind === "guided") {
      for (const [i, label] of ["Infinitif", "er / sie / es …", "Parfait (hat / ist …)"].entries()) {
        fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value: values[i] ?? "" } });
      }
    } else fireEvent.change(screen.getByRole("textbox"), { target: { value: values[0] } });
    fireEvent.click(screen.getByRole("button", { name: "Valider" }));
    if (!mocks.send.mock.calls.length) fireEvent.click(screen.getByRole("button", { name: "Valider" }));
    await waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(1));
    const input = answerSchema.parse(mocks.send.mock.calls[0]?.[0]);
    expect(input._input_kind).toBe(kind === "guided" ? "guided_verb" : "dictation");
    expect(input._mode).toBe("typing");
    expect(input._correct).toBe(correct);
    expect(validateAnswer(word, input).correct).toBe(correct);
    if (correct) expect(screen.queryByText(/Bonne réponse/)).toBeNull();
    else expect(screen.getByText(/Bonne réponse/)).toBeTruthy();
  });
  it("records a second attempt for each missed direction of the same word", async () => {
    const word = { id: "a", german: "das Haus", french: "la maison" };
    const other = { id: "b", german: "der Hund", french: "le chien" };
    render(<QueryClientProvider client={new QueryClient()}><ReviewSession title="Test" pool={[word, other]}
      items={[{ word, mode: "choice", dir: "de_fr" }, { word, mode: "choice", dir: "fr_de" }]}
      onQuit={() => {}} /></QueryClientProvider>);
    for (const wrong of ["le chien", "der Hund", "le chien", "der Hund"]) {
      fireEvent.click(screen.getByRole("button", { name: wrong }));
      await waitFor(() => expect(mocks.send).toHaveBeenCalled());
      fireEvent.click(screen.getByRole("button", { name: "Suivant" }));
    }
    expect(mocks.send.mock.calls.map((call) => (call as unknown as [{ _mode: string }])[0]._mode))
      .toEqual(["choice_de_fr", "choice_fr_de", "choice_de_fr", "choice_fr_de"]);
  });
});
describe("wrong letters highlighted", () => {
  it("highlights the wrong letters of a written answer", async () => {
    const word = { id: "w1", german: "die Stadt", french: "la ville" };
    const { container } = render(<QueryClientProvider client={new QueryClient()}><ReviewSession title="Test" pool={[word]}
      items={[{ word, mode: "typing" }]} onQuit={() => {}} /></QueryClientProvider>);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "die Stadd" } });
    fireEvent.click(screen.getByRole("button", { name: "Valider" }));
    // First miss: the "Presque !" box already shows the wrong letter highlighted.
    await waitFor(() => expect(container.querySelectorAll("mark")).toHaveLength(1));
    expect(container.querySelector("mark")?.textContent).toBe("d");
    fireEvent.click(screen.getByRole("button", { name: "Valider" }));
    await waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(1));
    expect(container.querySelector("mark")?.textContent).toBe("d");
    expect(screen.getByText(/Vous avez écrit/)).toBeTruthy();
  });
});
