import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { AUDIO_BUCKET, wordAudioSchema } from "@/lib/word-audio";
import { audioPathFor, VOICE } from "@/lib/word-audio.server";

/** Teacher-only: records the pronunciation of the chosen words once and keeps the files. */
export const generateWordAudio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => wordAudioSchema.parse(d))
  .handler(async ({ data, context }): Promise<{ saved: number; error?: string }> => {
    const { supabase, userId } = context;
    const { data: isTeacher } = await supabase.rpc("has_role", { _user_id: userId, _role: "teacher" });
    if (!isTeacher) throw new Error("Réservé aux enseignants");
    const { data: owns } = await supabase.rpc("owns_list", { _list: data.listId });
    if (!owns) throw new Error("Liste introuvable");
    const ids = [...new Set(data.wordIds)];
    const words = await supabase.from("words").select("id, german").eq("list_id", data.listId).in("id", ids);
    if (words.error) throw new Error("Impossible de charger les mots sélectionnés.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { generateSpeech, GatewayError, PaymentRequiredError, RateLimitError } = await import("@lovable.dev/ai-gateway");
    const files = supabaseAdmin.storage.from(AUDIO_BUCKET);
    let saved = 0;
    for (const word of words.data ?? []) {
      const target = await audioPathFor(word.german);
      if (!target) continue;
      const existing = await files.exists(target.path);
      if (!existing.data) {
        let audio: ArrayBuffer;
        try {
          const speech = await generateSpeech({
            model: "elevenlabs/eleven_v3",
            text: target.spoken,
            voice_id: VOICE.id,
            language_code: "de",
            output_format: "mp3_44100_64",
            voice_settings: { stability: 1 },
          });
          audio = await speech.arrayBuffer();
        } catch (e) {
          console.error("word audio generation failed", e);
          if (e instanceof PaymentRequiredError) return { saved, error: "Crédits IA épuisés pour le moment." };
          if (e instanceof RateLimitError) return { saved, error: "Trop de demandes, réessayez dans une minute." };
          if (e instanceof GatewayError) return { saved, error: "La voix IA est indisponible pour le moment." };
          throw e;
        }
        if (audio.byteLength < 500) return { saved, error: "L'audio reçu est vide, réessayez." };
        const upload = await files.upload(target.path, audio, { contentType: "audio/mpeg", cacheControl: "31536000", upsert: true });
        if (upload.error) { console.error("word audio upload failed", upload.error); return { saved, error: "L'audio n'a pas pu être enregistré." }; }
      }
      const update = await supabase.from("words").update({ audio_path: target.path }).eq("id", word.id).eq("german", word.german).select("id");
      if (!update.error && update.data.length) saved++;
    }
    return { saved };
  });
