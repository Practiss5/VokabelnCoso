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
  .handler(async ({ data, context }): Promise<{ ok: true; resetCode: string } | { error: string }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("student_codes")
      .select("code, student_id, revoked, classes(teacher_id)")
      .eq("id", data.codeId)
      .maybeSingle();
    const cls = row?.classes as { teacher_id: string } | null | undefined;
    if (!row || cls?.teacher_id !== context.userId) return { error: "Réservé à l'enseignant de la classe." };
    const { data: isTeacher } = await supabaseAdmin.rpc("has_role", { _user_id: context.userId, _role: "teacher" });
    if (!isTeacher) return { error: "Réservé à l'enseignant de la classe." };
    if (!row.student_id) return { error: "Ce code n'est pas encore activé : l'élève choisira son code secret à la première connexion." };
    if (row.revoked) return { error: "Réactive d'abord ce code." };
    // The old PIN stops working; the teacher never learns a credential: the student picks a new PIN.
    const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(row.student_id, { password: secret });
    if (error) {
      console.error("resetStudentPin", error.message);
      return { error: "Réinitialisation impossible, réessaie." };
    }
    // One-time code handed to the student in person; only its hash is stored, it expires after 24 h.
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const resetCode = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => alphabet[b % 32]).join("");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(resetCode));
    const token_hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    await supabaseAdmin.from("student_pin_resets").upsert({
      code_id: data.codeId, token_hash, failures: 0,
      expires_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    });
    await supabaseAdmin.from("student_codes").update({ pin_reset: true }).eq("id", data.codeId);
    await supabaseAdmin.from("student_login_attempts").delete().like("code", `${row.code}:%`);
    return { ok: true, resetCode };
  });
