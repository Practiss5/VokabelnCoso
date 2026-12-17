import { z } from "zod";

export const AUDIO_BATCH_SIZE = 5;
export const AUDIO_BUCKET = "word-audio";
const AUDIO_PATH = /^[0-9a-f]{64}\.mp3$/;

export const wordAudioSchema = z.object({
  listId: z.string().uuid(),
  wordIds: z.array(z.string().uuid()).min(1).max(AUDIO_BATCH_SIZE),
});

export function validAudioPath(path: string | null | undefined): string | null {
  return path && AUDIO_PATH.test(path) ? path : null;
}

/**
 * What the recorded voice says for an entry: stress marks and brackets are dropped,
 * a noun keeps its article and singular only, a verb keeps all its forms.
 */
export function spokenWord(german: string): string {
  const plain = german.normalize("NFD").replace(/[\u0323\u0331\u0332]/g, "").normalize("NFC").replace(/[[\]]/g, "");
  const noun = /^\s*(der|die|das)\s+\S/i.test(plain);
  const kept = noun ? plain.split(/[,(]/)[0] ?? "" : plain.replace(/\([^)]*\)/g, " ").replace(/…|\.{3}/g, " ");
  return kept.replace(/\s+/g, " ").replace(/\s+,/g, ",").trim().slice(0, 200);
}
