import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { loginEmail } from "@/lib/student-code";

/** Le gestionnaire des enseignants donne un nouveau mot de passe temporaire à un collègue enseignant. */
export const resetTeacherPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ identifier: z.string().trim().min(3).max(254) }).parse(input))
  .handler(async ({ data, context }): Promise<{ password: string } | { error: string }> => {
    const { data: allowed } = await context.supabase.rpc("can_manage_teachers");
    if (!allowed) return { error: "Réservé au gestionnaire des enseignants." };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const email = loginEmail(data.identifier).toLowerCase();
    let target: string | undefined;
    for (let page = 1; page <= 20 && !target; page++) {
      const { data: list, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) return { error: "Recherche impossible, réessaie." };
      target = list.users.find((u) => u.email?.toLowerCase() === email)?.id;
      if (list.users.length < 1000) break;
    }
    if (!target) return { error: "Aucun compte trouvé avec cet identifiant." };
    const { data: isTeacher } = await supabaseAdmin.rpc("has_role", { _user_id: target, _role: "teacher" });
    if (!isTeacher) return { error: "Ce compte n'est pas un compte enseignant." };
    const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
    const bytes = crypto.getRandomValues(new Uint32Array(10));
    const password = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(target, { password });
    if (error) {
      console.error("resetTeacherPassword", error.message);
      return { error: "Réinitialisation impossible, réessaie." };
    }
    return { password };
  });
