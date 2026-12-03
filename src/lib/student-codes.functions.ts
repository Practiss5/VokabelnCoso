import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * L'enseignant de la classe annule le code secret d'un élève qui l'a oublié ;
 * l'élève en choisit un nouveau à sa prochaine connexion. Le compte, l'historique et les devoirs restent intacts ;
 * les blocages de connexion liés à ce code sont levés.
 */
export const resetStudentPin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ codeId: z.uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<{ ok: true } | { error: string }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("student_codes")
      .select("code, student_id, revoked, classes(teacher_id)")
      .eq("id", data.codeId)
      .maybeSingle();
    const cls = row?.classes as { teacher_id: string } | null | undefined;
    if (!row || cls?.teacher_id !== context.userId) return { error: "Réservé à l'enseignant de la classe." };
    if (!row.student_id) return { error: "Ce code n'est pas encore activé : l'élève choisira son code secret à la première connexion." };
    if (row.revoked) return { error: "Réactive d'abord ce code." };
    // The old PIN stops working; the teacher never learns a credential: the student picks a new PIN.
    const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(row.student_id, { password: secret });
    if (error) {
      console.error("resetStudentPin", error.message);
      return { error: "Réinitialisation impossible, réessaie." };
    }
    await supabaseAdmin.from("student_codes").update({ pin_reset: true }).eq("id", data.codeId);
    await supabaseAdmin.from("student_login_attempts").delete().like("code", `${row.code}:%`);
    return { ok: true };
  });
