import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import { afterFailure, lockRemainingMs, type LockState } from "./login-lock";
import { isValidCode, isValidPin, normalizeCode, studentEmail } from "./student-code";

type Result =
  | { ok: true; access_token: string; refresh_token: string }
  | { ok: false; reason: "locked"; minutes: number }
  | { ok: false; reason: "wrong"; locked_minutes?: number };

export const studentLogin = createServerFn({ method: "POST" })
  .inputValidator((d: { code: string; pin: string }) => {
    const code = normalizeCode(String(d?.code ?? ""));
    const pin = String(d?.pin ?? "");
    if (!isValidCode(code) || !isValidPin(pin)) throw new Error("Code invalide");
    return { code, pin };
  })
  .handler(async ({ data }): Promise<Result> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date();
    // Lockouts are keyed per code AND per client network, so a stranger cannot lock a student out.
    const ip = (getRequestHeader("cf-connecting-ip") ?? getRequestHeader("x-forwarded-for")?.split(",")[0] ?? "unknown").trim();
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
    const ipKey = Array.from(new Uint8Array(digest).slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
    const lockKey = `${data.code}:${ipKey}`;
    // Unknown/revoked codes never create lock state, so nobody can lock arbitrary codes.
    // A revoked (or deleted) code must never sign in, even with the right PIN.
    const { data: codeRow } = await supabaseAdmin
      .from("student_codes")
      .select("revoked")
      .eq("code", data.code)
      .maybeSingle();
    if (!codeRow || codeRow.revoked) return { ok: false, reason: "wrong" };
    const { data: row } = await supabaseAdmin
      .from("student_login_attempts")
      .select("failures, lock_level, locked_until")
      .eq("code", lockKey)
      .maybeSingle();
    const state = row as LockState | null;
    const remaining = lockRemainingMs(state, now);
    if (remaining > 0) return { ok: false, reason: "locked", minutes: Math.ceil(remaining / 60000) };


    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
    const client = createClient(process.env["SUPABASE_URL"]!, key, {
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => {
          const h = new Headers(init?.headers);
          if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
          h.set("apikey", key);
          return fetch(input, { ...init, headers: h });
        },
      },
    });
    const { data: auth, error } = await client.auth.signInWithPassword({ email: studentEmail(data.code), password: data.pin });

    if (error || !auth.session) {
      const next = afterFailure(state, now);
      await supabaseAdmin
        .from("student_login_attempts")
        .upsert({ code: lockKey, ...next, updated_at: now.toISOString() });
      const lockedMs = lockRemainingMs(next, now);
      return lockedMs > 0 ? { ok: false, reason: "wrong", locked_minutes: Math.ceil(lockedMs / 60000) } : { ok: false, reason: "wrong" };
    }
    await supabaseAdmin.from("student_login_attempts").delete().eq("code", lockKey);
    return { ok: true, access_token: auth.session.access_token, refresh_token: auth.session.refresh_token };
  });

/** Pre-login code check, run server-side so the database lookup is not callable by anyone. */
export const checkStudentCode = createServerFn({ method: "POST" })
  .inputValidator((d: { code: string }) => {
    const code = normalizeCode(String(d?.code ?? ""));
    if (!isValidCode(code)) throw new Error("Code invalide");
    return { code };
  })
  .handler(async ({ data }): Promise<{ className: string; activated: boolean; reset: boolean } | null> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("student_codes")
      .select("student_id, revoked, pin_reset, classes(name)")
      .eq("code", data.code)
      .maybeSingle();
    if (!row || row.revoked) return null;
    const cls = row.classes as { name: string } | null;
    const reset = row.student_id !== null && row.pin_reset;
    return { className: cls?.name ?? "", activated: row.student_id !== null && !reset, reset };
  });

/** After a teacher reset, the student (holder of the code) chooses a new PIN and is signed in. */
export const chooseNewStudentPin = createServerFn({ method: "POST" })
  .inputValidator((d: { code: string; pin: string; resetCode: string }) => {
    const code = normalizeCode(String(d?.code ?? ""));
    const pin = String(d?.pin ?? "");
    const resetCode = String(d?.resetCode ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!isValidCode(code) || !isValidPin(pin) || resetCode.length !== 8) throw new Error("Code invalide");
    return { code, pin, resetCode };
  })
  .handler(async ({ data }): Promise<Result> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("student_codes")
      .select("id, student_id, revoked, pin_reset")
      .eq("code", data.code)
      .maybeSingle();
    if (!row || row.revoked || !row.pin_reset || !row.student_id) return { ok: false, reason: "wrong" };
    // Only the holder of the one-time reset code given by the teacher may choose the new PIN.
    const { data: reset } = await supabaseAdmin
      .from("student_pin_resets")
      .select("token_hash, expires_at, failures")
      .eq("code_id", row.id)
      .maybeSingle();
    if (!reset || new Date(reset.expires_at) < new Date() || reset.failures >= 5) return { ok: false, reason: "wrong" };
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data.resetCode));
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    if (hash !== reset.token_hash) {
      await supabaseAdmin.from("student_pin_resets").update({ failures: reset.failures + 1 }).eq("code_id", row.id);
      return { ok: false, reason: "wrong" };
    }
    // Claim the reset atomically so only one PIN choice wins.
    const { data: claimed } = await supabaseAdmin
      .from("student_codes")
      .update({ pin_reset: false })
      .eq("id", row.id)
      .eq("pin_reset", true)
      .select("id");
    if (!claimed?.length) return { ok: false, reason: "wrong" };
    const { error: upErr } = await supabaseAdmin.auth.admin.updateUserById(row.student_id, { password: data.pin });
    if (upErr) {
      await supabaseAdmin.from("student_codes").update({ pin_reset: true }).eq("id", row.id);
      return { ok: false, reason: "wrong" };
    }
    await supabaseAdmin.from("student_pin_resets").delete().eq("code_id", row.id);
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
    const client = createClient(process.env["SUPABASE_URL"]!, key, {
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    });
    const { data: auth, error } = await client.auth.signInWithPassword({ email: studentEmail(data.code), password: data.pin });
    if (error || !auth.session) return { ok: false, reason: "wrong" };
    return { ok: true, access_token: auth.session.access_token, refresh_token: auth.session.refresh_token };
  });
