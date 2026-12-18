import { spokenWord } from "@/lib/word-audio";

/** Change the version to record every word again with another voice. */
export const VOICE = { id: "6WwXjDDEMyNmFG95zycZ", version: "v1" } as const;

/** Same spoken text and voice always give the same file, so copies of a list reuse it at no cost. */
export async function audioPathFor(german: string): Promise<{ spoken: string; path: string } | null> {
  const spoken = spokenWord(german);
  if (!spoken) return null;
  const bytes = new TextEncoder().encode(`${VOICE.id}|${VOICE.version}|${spoken}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return { spoken, path: `${hex}.mp3` };
}
