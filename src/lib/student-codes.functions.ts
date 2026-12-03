import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * L'enseignant de la classe donne un nouveau code secret (6 chiffres) à un élève
 * qui l'a oublié. Le compte, l'historique et les devoirs restent intacts ;
 * les blocages de connexion liés à ce code sont levés.
 */
export const resetStudentPin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ codeId: z.uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<{ pin: string } | { error: string }> => {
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
    const bytes = crypto.getRandomValues(new Uint32Array(1));
    const pin = String(bytes[0]! % 1_000_000).padStart(6, "0");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(row.student_id, { password: pin });
    if (error) {
      console.error("resetStudentPin", error.message);
      return { error: "Réinitialisation impossible, réessaie." };
    }
    await supabaseAdmin.from("student_login_attempts").delete().like("code", `${row.code}:%`);
    return { pin };
  });
