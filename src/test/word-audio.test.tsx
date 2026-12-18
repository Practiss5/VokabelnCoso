import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { spokenWord, validAudioPath } from "@/lib/word-audio";
import { audioPathFor, VOICE } from "@/lib/word-audio.server";

const loadWordAudio = vi.hoisted(() => vi.fn());
vi.mock("@/lib/word-audio-player", () => ({ loadWordAudio }));
import { GermanAudio } from "@/components/GermanAudio";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); loadWordAudio.mockReset(); });

describe("Recorded word pronunciation", () => {
  it("uses the teacher's chosen Eldrin voice", () => {
    expect(VOICE.id).toBe("6WwXjDDEMyNmFG95zycZ");
  });
  it("reads only the word: article and singular for nouns, every form for verbs", () => {
    expect(spokenWord("der Spọrtplatz, ”-e")).toBe("der Sportplatz");
    expect(spokenWord("die Strasse, -n")).toBe("die Strasse");
    expect(spokenWord("der Käse (Sg.)")).toBe("der Käse");
    expect(spokenWord("die Eltern (Pl.)")).toBe("die Eltern");
    expect(spokenWord("fẹrnsehen, er sieht fẹrn, hat ferngesehen")).toBe("fernsehen, er sieht fern, hat ferngesehen");
    expect(spokenWord("sich aufregen, er regt sich … auf")).toBe("sich aufregen, er regt sich auf");
    expect(spokenWord("  ")).toBe("");
  });
  it("gives the same file for the same spoken word, so a copied list reuses it", async () => {
    const a = await audioPathFor("der Spọrtplatz, ”-e");
    const b = await audioPathFor("der Sportplatz, ¨-e");
    const c = await audioPathFor("die Katze");
    expect(a?.path).toBe(b?.path);
    expect(a?.path).not.toBe(c?.path);
    expect(validAudioPath(a?.path)).toBe(a?.path);
    expect(validAudioPath("../autre.mp3")).toBeNull();
    expect(await audioPathFor(" ")).toBeNull();
  });
  it("plays the recording instead of the device voice when the word has one", async () => {
    const play = vi.fn(() => Promise.resolve());
    const created: string[] = [];
    vi.stubGlobal("Audio", class { onended: (() => void) | null = null; onerror: (() => void) | null = null; play = play; pause = vi.fn(); constructor(url: string) { created.push(url); } });
    const speak = vi.fn();
    vi.stubGlobal("speechSynthesis", { getVoices: () => [{ lang: "de-DE", localService: true }], speak, cancel: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text: string) {} });
    loadWordAudio.mockReturnValue(Promise.resolve("blob:enregistrement"));
    render(<GermanAudio text="der Hund" audioPath={`${"a".repeat(64)}.mp3`} />);
    const button = await screen.findByRole("button", { name: "Écouter le mot" });
    await vi.waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(created).toEqual(["blob:enregistrement"]);
    expect(play).toHaveBeenCalledTimes(1);
    expect(speak).not.toHaveBeenCalled();
  });
  it("falls back to the device voice when the recording cannot be loaded", async () => {
    const speak = vi.fn();
    vi.stubGlobal("speechSynthesis", { getVoices: () => [{ lang: "de-DE", localService: true }], speak, cancel: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text: string) {} });
    loadWordAudio.mockReturnValue(Promise.reject(new Error("hors ligne")));
    render(<GermanAudio text="der Hund" audioPath={`${"a".repeat(64)}.mp3`} />);
    const button = await screen.findByRole("button", { name: "Écouter le mot" });
    await vi.waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(speak).toHaveBeenCalledTimes(1);
  });
  it("plays a saved recording even without a German device voice, and replays the same file", async () => {
    const play = vi.fn(() => Promise.resolve());
    const created: string[] = [];
    vi.stubGlobal("Audio", class {
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      play = play; pause = vi.fn();
      constructor(url: string) { created.push(url); }
    });
    const speak = vi.fn();
    vi.stubGlobal("speechSynthesis", { getVoices: () => [], speak, cancel: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text: string) {} });
    loadWordAudio.mockReturnValue(Promise.resolve("blob:eldrin"));
    render(<GermanAudio text="das Haus" audioPath={`${"b".repeat(64)}.mp3`} />);
    const button = await screen.findByRole("button", { name: "Écouter le mot" });
    await vi.waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("button", { name: "Arrêter la lecture" }));
    fireEvent.click(screen.getByRole("button", { name: "Écouter le mot" }));
    expect(created).toEqual(["blob:eldrin", "blob:eldrin"]);
    expect(play).toHaveBeenCalledTimes(2);
    expect(loadWordAudio).toHaveBeenCalledTimes(1);
    expect(speak).not.toHaveBeenCalled();
  });
});
