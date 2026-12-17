import { supabase } from "@/integrations/supabase/client";
import { AUDIO_BUCKET, validAudioPath } from "@/lib/word-audio";

const loaded = new Map<string, Promise<string>>();

/** Recorded pronunciation as a playable address; each file is fetched once per visit. */
export function loadWordAudio(path: string | null | undefined): Promise<string> | null {
  const valid = validAudioPath(path);
  if (!valid) return null;
  let url = loaded.get(valid);
  if (!url) {
    url = supabase.storage.from(AUDIO_BUCKET).download(valid).then(({ data, error }) => {
      if (error || !data) throw error ?? new Error("Audio introuvable");
      return URL.createObjectURL(data);
    });
    url.catch(() => loaded.delete(valid));
    loaded.set(valid, url);
  }
  return url;
}
