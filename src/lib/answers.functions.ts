import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { answerSchema, upgradeAnswerPayload, validateAnswer } from "@/lib/answer-validation";
import { requiresPlural } from "@/lib/noun-plural";

/** Definitive refusal: the device may forget the answer. */
const refused = (message: string) => ({ error: { message, refused: true } });
/** Temporary failure: the device keeps the answer and sends it again later. */
const retry = (message: string) => ({ error: { message, refused: false } });

export const submitAnswer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => answerSchema.parse(upgradeAnswerPayload(input)))
  .handler(async ({ data, context }) => {
    const { data: role, error: roleError } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "student" });
    if (roleError) return retry("Vérification impossible pour l’instant. Réessaie.");
    if (!role) return refused("Accès refusé.");
    const { data: word, error } = await context.supabase.from("words").select("id,list_id,german,french,example_de").eq("id", data._word).maybeSingle();
    if (error) return retry("Mot indisponible pour l’instant. Réessaie.");
    if (!word) return refused("Mot indisponible.");
    const { data: allowed, error: accessError } = await context.supabase.rpc("student_can_access_list", { _list: word.list_id });
    if (accessError) return retry("Vérification impossible pour l’instant. Réessaie.");
    if (!allowed) return refused("Accès refusé.");
    // The service-only RPC validates the homework and writes its tag atomically.
    // Words outside its selection still count for personal progress, without a tag.
    let plural = false;
    if (data._homework && data._mode === "typing") {
      const { data: hw, error: hwError } = await context.supabase.from("homeworks")
        .select("list_id, word_ids, requirements, archived_at").eq("id", data._homework).maybeSingle();
      if (hwError) return retry("Impossible de vérifier le devoir. Réessaie.");
      plural = !!hw && hw.list_id === word.list_id && !hw.archived_at
        && (!hw.word_ids?.length || hw.word_ids.includes(word.id)) && requiresPlural(hw.requirements);
    }
    const result = validateAnswer(word, data, plural);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: saveError } = await supabaseAdmin.rpc("record_verified_answer", {
      _student: context.userId, _word: word.id, _mode: data._mode,
      _correct: result.correct, _given: result.given,
      ...(result.error ? { _error: result.error } : {}),
      ...(data._homework ? { _homework: data._homework } : {}),
    });
    if (saveError) return retry("Réponse non enregistrée. Réessaie.");
    return { error: null };
  });