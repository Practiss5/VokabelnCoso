import { supabase } from "@/integrations/supabase/client";
import { ANSWER_FORMAT } from "@/lib/answer-validation";
import { submitAnswer } from "@/lib/answers.functions";

/** Answers that could not reach the server (Wi-Fi cut) wait here, one queue per student, and are re-sent later. */
export const QUEUE_KEY = "vokabeln:pending-answers";
/** Answers the server kept failing on, set aside so they do not block the others; retried at each app start. */
export const UNSENT_KEY = "vokabeln:unsent-answers";
export type AnswerArgs = { _v?: number; _word: string; _mode: string; _correct: boolean; _given?: string; _error?: string; _alternatives?: string[]; _homework?: string; _noun_forms?: [string, string]; _input_kind?: "guided_verb" | "dictation" | "written"; _verb_forms?: [string, string, string] };
/** `refused: true` = the server's definitive answer; any other failure is worth another try. */
type Rpc = (args: AnswerArgs) => Promise<{ error: { message: string; refused?: boolean } | null }>;
type Stored = { v: number; at: number; tries: number; args: AnswerArgs };

const MAX_TRIES = 8;

const defaultRpc: Rpc = async (args) => {
  return submitAnswer({ data: args });
};

/** Signed-in user id from the local session (no network needed). */
async function sessionUser(): Promise<string | null> {
  try { return (await supabase.auth.getSession()).data.session?.user.id ?? null; } catch { return null; }
}

/** Network failures: retried without counting against the answer. */
export function isNetworkError(msg: string): boolean {
  return /fetch|network|load failed|timeout|offline/i.test(msg);
}
/** Session problems: keep the answer, it will be sent when its student is signed in again. */
function isAuthError(msg: string): boolean {
  return /jwt|auth|not authenticated|permission denied|401|403/i.test(msg);
}

const keyOf = (user: string) => `${QUEUE_KEY}:${user}`;
const unsentKeyOf = (user: string) => `${UNSENT_KEY}:${user}`;
/** Reads a stored list; entries saved by earlier versions (bare answers) are wrapped, never dropped. */
function read(key: string): Stored[] {
  let raw: unknown;
  try { raw = JSON.parse(localStorage.getItem(key) ?? "[]"); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  const out: Stored[] = [];
  for (const e of raw as unknown[]) {
    if (!e || typeof e !== "object") continue;
    const o = e as Record<string, unknown>;
    if (o["args"] && typeof o["args"] === "object") {
      out.push({ v: typeof o["v"] === "number" ? o["v"] : 1, at: typeof o["at"] === "number" ? o["at"] : Date.now(), tries: typeof o["tries"] === "number" ? o["tries"] : 0, args: o["args"] as AnswerArgs });
    } else out.push({ v: 1, at: Date.now(), tries: 0, args: e as AnswerArgs });
  }
  return out;
}
function write(key: string, q: Stored[]) {
  if (q.length) localStorage.setItem(key, JSON.stringify(q));
  else localStorage.removeItem(key);
}
/** Answers still waiting to be sent. */
export function pendingCount(user: string) { return typeof localStorage === "undefined" ? 0 : read(keyOf(user)).length; }
/** Answers set aside after repeated failures: kept on the device, not yet saved on the account. */
export function unsentCount(user: string) { return typeof localStorage === "undefined" ? 0 : read(unsentKeyOf(user)).length; }

/** Puts set-aside answers back in front of the queue (after a reload or an update of the app). */
export function retryUnsent(user: string): number {
  if (typeof localStorage === "undefined") return 0;
  const back = read(unsentKeyOf(user)).map((e) => ({ ...e, tries: 0 }));
  if (back.length) write(keyOf(user), [...back, ...read(keyOf(user))]);
  write(unsentKeyOf(user), []);
  return back.length;
}

/** "ok" = saved, "queued" = kept locally for later, "error" = definitively refused by the server. */
export async function sendAnswer(args: AnswerArgs, rpc: Rpc = defaultRpc, user?: string | null): Promise<"ok" | "queued" | { error: string }> {
  const uid = user === undefined ? await sessionUser() : user;
  if (!uid) return { error: "Session expirée : reconnecte-toi." };
  const stamped: AnswerArgs = { ...args, _v: ANSWER_FORMAT };
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  if (!offline) {
    try {
      const { error } = await rpc(stamped);
      if (!error) { void flushAnswers(rpc, uid); return "ok"; }
      if (error.refused) return { error: error.message };
    } catch { /* unreachable or outdated server: keep the answer */ }
  }
  try {
    write(keyOf(uid), [...read(keyOf(uid)), { v: ANSWER_FORMAT, at: Date.now(), tries: 0, args: stamped }]);
    return "queued";
  } catch {
    return { error: "Cet appareil ne peut pas garder la réponse. Libère de l’espace ou réessaie avec une connexion." };
  }
}

let flushing = false;
/** Re-sends the signed-in student's waiting answers in order; never sends another student's answers. */
export async function flushAnswers(rpc: Rpc = defaultRpc, user?: string | null): Promise<number> {
  if (flushing || typeof localStorage === "undefined") return 0;
  const uid = user === undefined ? await sessionUser() : user;
  if (!uid || flushing) return 0;
  flushing = true;
  let sent = 0;
  try {
    for (;;) {
      const head = read(keyOf(uid))[0];
      if (!head) break;
      let res: Awaited<ReturnType<Rpc>>;
      try { res = await rpc(head.args); } catch (e) { res = { error: { message: String((e as Error)?.message ?? e) } }; }
      const err = res.error;
      // Answers given during the call were appended behind the head: re-read before rewriting.
      const rest = read(keyOf(uid)).slice(1);
      if (err && !err.refused) {
        if (isNetworkError(err.message) || isAuthError(err.message)) break;
        if (head.tries + 1 < MAX_TRIES) { write(keyOf(uid), [{ ...head, tries: head.tries + 1 }, ...rest]); break; }
        write(unsentKeyOf(uid), [...read(unsentKeyOf(uid)), head]);
      }
      // A definitive refusal is not retried in this pass, but a replayed answer must
      // still be reported as unsaved instead of making an empty queue look fully saved.
      if (err?.refused) write(unsentKeyOf(uid), [...read(unsentKeyOf(uid)), head]);
      write(keyOf(uid), rest);
      if (!err) sent++;
    }
  } finally { flushing = false; }
  return sent;
}

let started = false;
export function startAnswerSync() {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("online", () => void flushAnswers());
  setInterval(() => void flushAnswers(), 15000);
  void sessionUser().then((uid) => { if (uid) retryUnsent(uid); return flushAnswers(); });
}
