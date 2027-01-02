import { Link } from "@tanstack/react-router";
import { GermanWord } from "@/components/GermanWord";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { DAILY_GOAL, nextHomeworkMode, computeStreak, dueCountdown, homeworkCsv, homeworkStatus, homeworkTargets, HW_MODES, HW_RATES, type HwMode, type HwRequirements } from "@/lib/vocab";
import { formatDuration } from "@/lib/study-time";
import { computeBadges } from "@/lib/badges";
import { isMasteredList, longestRun, type WardrobeStats } from "@/lib/wardrobe";
import { Avatar, Wardrobe } from "@/components/Wardrobe";
import { fetchAllReviews } from "@/lib/fetch-all";
import { fetchReviewHistory } from "@/lib/review-history";
import { homeworkWordIds } from "@/lib/homework-words";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { myDuelsQuery, pendingDuels } from "@/lib/duels";
import { HomeworkDirectionProgress } from "@/components/HomeworkDirectionProgress";
import { Checkbox } from "@/components/ui/checkbox";
import { homeworksForStudent } from "@/lib/homework-targets";
import { homeworkReviewScope } from "@/lib/homework-review-scope";

const fmt = (d: string) => new Date(d).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
/** Copy of a homework for another class: same list, words, instructions and thresholds, untouched. */
export const dupPayload = (h: { list_id: string; instructions: string; word_ids: string[] | null; requirements: HwRequirements | null }, teacherId: string, classId: string, dueIso: string) =>
  ({ teacher_id: teacherId, class_id: classId, list_id: h.list_id, due_at: dueIso, instructions: h.instructions, word_ids: h.word_ids, requirements: h.requirements });
/** One independent homework per ticked class, each with its own deadline; only the current class can be limited to some students. Null when a date is missing. */
export function classHomeworkRows<B extends object>(base: B, current: { classId: string; due: string; studentIds: string[] | null }, others: ReadonlyMap<string, string>) {
  const entries: [string, string][] = [[current.classId, current.due], ...[...others].filter(([id]) => id !== current.classId)];
  if (entries.some(([, d]) => !d || Number.isNaN(new Date(d).getTime()))) return null;
  return entries.map(([class_id, d]) => ({
    ...base, class_id, due_at: new Date(d).toISOString(),
    // Same keys on every row (one bulk insert); null = the whole class.
    student_ids: class_id === current.classId ? current.studentIds : null,
  }));
}
const toLocalInput = (d: string) => { const x = new Date(d); return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

type Hw = {
  id: string; list_id: string; due_at: string; instructions: string; created_at: string;
  word_ids: string[] | null; requirements: HwRequirements | null; coverage_rule?: boolean; archived_at?: string | null; student_ids?: string[] | null;
  vocab_lists: { title: string; words: { id: string }[] } | null;
};
const HW_SELECT = "id, list_id, due_at, instructions, created_at, word_ids, requirements, coverage_rule, archived_at, student_ids, vocab_lists(title, words(id))";
/** Words of the homework: the selected ones (still in the list), or the whole list. */
const hwWords = (h: Hw) => {
  const all = h.vocab_lists?.words.map((w) => w.id) ?? [];
  return homeworkWordIds(h.word_ids, all);
};
/** Preserve a previously completed frozen selection, otherwise use only its surviving words. */
const hwStatus = (h: Hw, reviews: Parameters<typeof homeworkStatus>[1]) => {
  const available = h.vocab_lists?.words.map((w) => w.id) ?? [];
  return homeworkStatus(h.word_ids?.length ? h.word_ids : available, reviews, h.created_at, h.due_at, h.requirements, h.id, h.coverage_rule ?? true, available);
};
const partsText = (parts: ReturnType<typeof homeworkStatus>["parts"]) =>
   parts.map((p) => `${p.label} ${p.got}/${p.need} · ${p.covered}/${p.total} mots travaillés ${nextHomeworkMode([p]) === null ? "✅" : "⏳"}`).join(" · ");

/** Teacher: give homework to a class and see who did it. */
export function TeacherHomework({ classId, students }: { classId: string; students: { id: string; full_name: string }[] }) {
  const qc = useQueryClient();
  const [listId, setListId] = useState("");
  const [due, setDue] = useState("");
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [req, setReq] = useState<HwRequirements>({ choice: 0.7, typing: 0.7 });
  const [dup, setDup] = useState<string | null>(null);
  // null = the whole class; otherwise only the ticked students get the homework.
  const [only, setOnly] = useState<Set<string> | null>(null);
  // Other classes that get the same homework, each with its own deadline (class id → local date).
  const [others, setOthers] = useState<Map<string, string>>(new Map());
  const [showArchived, setShowArchived] = useState(false);
  const { data, error: loadError, refetch } = useQuery({
    queryKey: ["homeworks", classId],
    staleTime: 30_000,
    queryFn: async () => {
      const { data: u, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!u.user) throw new Error("Connexion requise");
      const [hw, lists, classes] = await Promise.all([
        supabase.from("homeworks").select(HW_SELECT).eq("class_id", classId).order("due_at", { ascending: false }),
        supabase.from("vocab_lists").select("id, title").eq("teacher_id", u.user!.id).order("title"),
        supabase.from("classes").select("id, name").eq("teacher_id", u.user!.id).order("name"),
      ]);
      for (const result of [hw, lists, classes]) if (result.error) throw result.error;
      return { hw: (hw.data ?? []) as unknown as Hw[], lists: lists.data ?? [], classes: classes.data ?? [] };
    },
  });
  const scope = homeworkReviewScope(data?.hw ?? [], showArchived);
  const studentIds = students.map((s) => s.id).sort();
  const { data: progress, error: progressError, refetch: refetchProgress } = useQuery({
    queryKey: ["homeworks", classId, "progress", scope.ids, studentIds],
    enabled: !!data,
    staleTime: 30_000,
    retry: 1,
    queryFn: async () => {
      const [rev, times] = await Promise.all([
        studentIds.length ? Promise.all(scope.visible.map((h) => {
          const filter = homeworkReviewScope([h], showArchived).filter;
          return filter ? fetchReviewHistory((table, from, to) => supabase.from(table).select("id, student_id, word_id, created_at, mode, correct, homework_id").in("student_id", studentIds).or(filter).order("created_at").order("id").range(from, to)) : Promise.resolve([]);
        })).then((histories) => [...new Map(histories.flat().map((r) => [r.id, r])).values()]) : Promise.resolve([]),
        scope.ids.length ? fetchAllReviews((from, to) => supabase.from("homework_time").select("homework_id, student_id, seconds").in("homework_id", scope.ids).order("homework_id").order("student_id").range(from, to)) : Promise.resolve([]),
      ]);
      const time = new Map(times.map((t) => [`${t.homework_id}:${t.student_id}`, t.seconds]));
      return { rev, time };
    },
  });
  const { data: listWords } = useQuery({
    queryKey: ["hw-list-words", listId],
    enabled: !!listId,
    queryFn: async () => (await supabase.from("words").select("id, german, french").eq("list_id", listId).order("created_at")).data ?? [],
  });

  function chooseList(id: string) {
    setListId(id);
    setPicked(new Set());
    if (id) void supabase.from("words").select("id").eq("list_id", id).then(({ data: w }) => setPicked(new Set((w ?? []).map((x) => x.id))));
  }
  function toggleWord(id: string) {
    setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  function toggleMode(m: HwMode) {
    setReq((r) => { const n = { ...r }; if (n[m] != null) { delete n[m]; if (m === "choice") delete n.choice_dir; if (m === "typing") delete n.require_plural; } else n[m] = 0.7; return n; });
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!picked.size) { toast.error("Choisis au moins un mot."); return; }
    if (!HW_MODES.some((m) => req[m.id] != null)) { toast.error("Choisis au moins un exercice."); return; }
    if (only && !only.size) { toast.error("Choisis au moins un élève."); return; }
    const { data: u } = await supabase.auth.getUser();
    const rows = classHomeworkRows(
      // Always freeze the chosen words: words added to the list later never join this homework.
      { teacher_id: u.user!.id, list_id: listId, instructions: text.trim(), word_ids: [...picked], requirements: req },
      { classId, due, studentIds: only ? [...only] : null }, others,
    );
    if (!rows) { toast.error("Indique une date limite pour chaque classe cochée."); return; }
    // Make sure every chosen class can open the list.
    const shared = await supabase.from("list_assignments").upsert(rows.map((r) => ({ list_id: listId, class_id: r.class_id })), { onConflict: "list_id,class_id", ignoreDuplicates: true });
    if (shared.error) { toast.error(shared.error.message); return; }
    // One insert: either every class gets its homework or none does.
    const { error } = await supabase.from("homeworks").insert(rows);
    if (error) { toast.error(error.message); return; }
    toast.success(rows.length > 1 ? `Devoir donné à ${rows.length} classes` : only ? `Devoir donné à ${only.size} élève${only.size > 1 ? "s" : ""}` : "Devoir donné à la classe");
    setText(""); setDue(""); setListId(""); setPicked(new Set()); setOnly(null); setOthers(new Map());
    for (const r of rows) qc.invalidateQueries({ queryKey: ["homeworks", r.class_id] });
    qc.invalidateQueries({ queryKey: ["class", classId] });
  }
  async function duplicate(h: Hw, f: FormData) {
    const cls = String(f.get("cls") ?? ""), dueStr = String(f.get("due") ?? "");
    if (!cls || !dueStr) return;
    const { data: u } = await supabase.auth.getUser();
    await supabase.from("list_assignments").upsert({ list_id: h.list_id, class_id: cls }, { onConflict: "list_id,class_id", ignoreDuplicates: true });
    const { error } = await supabase.from("homeworks").insert(dupPayload(h, u.user!.id, cls, new Date(dueStr).toISOString()));
    if (error) { toast.error(error.message); return; }
    toast.success(`Devoir dupliqué vers ${data?.classes.find((c) => c.id === cls)?.name ?? "la classe"}`);
    setDup(null);
    qc.invalidateQueries({ queryKey: ["homeworks", cls] });
  }
  async function remove(id: string) {
    if (!confirm("Supprimer définitivement ce devoir ? Le temps passé et son suivi seront perdus. Pour les garder, utilisez plutôt « Archiver ».")) return;
    await supabase.from("homeworks").delete().eq("id", id);
    qc.invalidateQueries({ queryKey: ["homeworks", classId] });
  }

  async function archive(id: string, on: boolean) {
    const { error } = await supabase.rpc("set_homework_archived", { _hw: id, _archived: on });
    if (error) { toast.error(error.message); return; }
    toast.success(on ? "Devoir archivé : résultats et temps conservés." : "Devoir restauré.");
    qc.invalidateQueries({ queryKey: ["homeworks", classId] });
  }

  function exportCsv(title: string, dueAt: string, st: { s: { full_name: string }; r: ReturnType<typeof homeworkStatus>; seconds: number }[]) {
    const due = new Date(dueAt).toLocaleDateString("fr-FR");
    const csv = homeworkCsv(title, due, new Date(dueAt).getTime() < Date.now(), st.map(({ s, r, seconds }) => ({ name: s.full_name || "—", done: r.done, total: r.total, parts: r.parts, seconds })));
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `devoir-${title.replace(/[^\p{L}\p{N}]+/gu, "-")}-${due.replace(/\//g, "-")}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  return (
    <section className="word-card space-y-4 p-4">
      <h2 className="text-xl font-bold">📅 Devoirs</h2>
      {loadError && <div role="alert"><p>Impossible de charger les devoirs. Réessayez sans quitter la classe.</p><Button onClick={() => void refetch()}>Réessayer les devoirs</Button></div>}
      {!data && !loadError && <p role="status">Chargement des devoirs…</p>}
      <form onSubmit={create} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Liste à réviser
            <select required value={listId} onChange={(e) => chooseList(e.target.value)} className="mt-1 block h-10 w-full rounded-md border border-input bg-background px-3">
              <option value="">Choisir…</option>
              {data?.lists.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
            </select>
          </label>
          <label className="text-sm">À faire pour le
            <Input required type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className="mt-1" />
          </label>
          <label className="text-sm sm:col-span-2">Consigne (facultatif)
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Ex. : apprendre les mots de la page 12" className="mt-1" />
          </label>
        </div>

        {listId && listWords && (
          <fieldset className="rounded-lg border p-3">
            <legend className="px-1 text-sm font-semibold">Mots du devoir : {picked.size} sur {listWords.length}</legend>
            <div className="mb-2 flex gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setPicked(new Set(listWords.map((w) => w.id)))}>Tout cocher</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setPicked(new Set())}>Tout décocher</Button>
            </div>
            <div className="grid max-h-64 gap-1 overflow-y-auto sm:grid-cols-2">
              {listWords.map((w) => (
                <label key={w.id} className="flex cursor-pointer items-center gap-2 rounded bg-secondary px-2 py-1 text-sm">
                  <input type="checkbox" checked={picked.has(w.id)} onChange={() => toggleWord(w.id)} className="h-4 w-4" />
                  <span><b><GermanWord text={w.german} /></b> — {w.french}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <fieldset className="rounded-lg border p-3">
          <legend className="px-1 text-sm font-semibold">Exercices demandés et seuil de réussite</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {HW_MODES.map((m) => {
              const on = req[m.id] != null;
              return (
                <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-secondary px-2 py-1.5">
                  <label className="flex cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" checked={on} onChange={() => toggleMode(m.id)} className="h-4 w-4" />
                    {m.label}
                  </label>
                  <div className="flex items-center gap-1">
                  <select aria-label={`Seuil ${m.label}`} disabled={!on} value={req[m.id] ?? 0.7}
                    onChange={(e) => setReq((r) => ({ ...r, [m.id]: Number(e.target.value) }))}
                    className="h-8 rounded-md border border-input bg-background px-2 text-sm disabled:opacity-40">
                    {HW_RATES.map((v) => <option key={v} value={v}>{Math.round(v * 100)} %</option>)}
                  </select>
                  </div>
                  {m.id === "typing" && <label className="flex w-full cursor-pointer items-center gap-2 border-t border-border pt-2 text-sm">
                    <Checkbox checked={on && req.require_plural === true} disabled={!on}
                      onCheckedChange={(checked) => setReq((r) => ({ ...r, require_plural: checked === true }))} />
                    Exiger le pluriel des noms
                  </label>}
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Le devoir est « fait » quand, avant la date limite, l'élève a réussi le pourcentage demandé des mots dans chaque exercice coché.</p>
        </fieldset>
        <fieldset className="rounded-lg border p-3">
          <legend className="px-1 text-sm font-semibold">Pour qui ?</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
            <label className="flex cursor-pointer items-center gap-2">
              <input type="radio" name="hw-target" checked={!only} onChange={() => setOnly(null)} className="h-4 w-4" />
              Toute la classe
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input type="radio" name="hw-target" checked={!!only} onChange={() => setOnly(new Set())} disabled={!students.length} className="h-4 w-4" />
              Certains élèves seulement{only ? ` (${only.size} sur ${students.length})` : ""}
            </label>
          </div>
          {only && (
            <>
              <div className="mt-2 grid max-h-64 gap-1 overflow-y-auto sm:grid-cols-2">
                {students.map((s) => (
                  <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded bg-secondary px-2 py-1 text-sm">
                    <input type="checkbox" checked={only.has(s.id)} className="h-4 w-4"
                      onChange={() => setOnly((o) => { const n = new Set(o); if (n.has(s.id)) n.delete(s.id); else n.add(s.id); return n; })} />
                    <span className="min-w-0 truncate">{s.full_name || "—"}</span>
                  </label>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Seuls les élèves cochés verront ce devoir, présenté comme un devoir habituel. Les autres ne voient rien.</p>
            </>
          )}
        </fieldset>
        {data && data.classes.some((c) => c.id !== classId) && (
          <fieldset className="rounded-lg border p-3">
            <legend className="px-1 text-sm font-semibold">Donner aussi à d'autres classes{others.size ? ` (${others.size})` : ""}</legend>
            <div className="grid gap-1">
              {data.classes.filter((c) => c.id !== classId).map((c) => {
                const on = others.has(c.id);
                return (
                  <div key={c.id} className="grid items-center gap-2 rounded bg-secondary px-2 py-1.5 text-sm sm:grid-cols-[minmax(0,1fr)_auto]">
                    <label className="flex min-w-0 cursor-pointer items-center gap-2">
                      <input type="checkbox" checked={on} className="h-4 w-4 shrink-0"
                        onChange={() => setOthers((o) => { const n = new Map(o); if (n.has(c.id)) n.delete(c.id); else n.set(c.id, due); return n; })} />
                      <span className="truncate">{c.name}</span>
                    </label>
                    {on && <Input required type="datetime-local" aria-label={`Date limite pour ${c.name}`} value={others.get(c.id) ?? ""}
                      onChange={(e) => setOthers((o) => new Map(o).set(c.id, e.target.value))} className="h-9 w-full sm:w-auto" />}
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Chaque classe cochée reçoit son propre devoir, avec sa date limite, les mêmes mots et les mêmes exercices.{only ? " Le choix de certains élèves ne vaut que pour cette classe : les autres classes le reçoivent en entier." : ""}</p>
          </fieldset>
        )}
        <Button type="submit">{others.size ? `Donner en devoir à ${others.size + 1} classes` : "Donner en devoir"}</Button>
      </form>
      {data && data.hw.some((h) => h.archived_at) && (
        <Button size="sm" variant="outline" onClick={() => setShowArchived((v) => !v)}>
          {showArchived ? "Voir les devoirs en cours" : `🗄️ Voir les devoirs archivés (${data.hw.filter((h) => h.archived_at).length})`}
        </Button>
      )}
      {progressError && <div role="alert"><p>Impossible de charger le suivi des devoirs. Vos devoirs restent accessibles.</p><Button onClick={() => void refetchProgress()}>Réessayer le suivi des devoirs</Button></div>}
      {scope.visible.map((h) => {
        if (!progress) return <div key={h.id} className="rounded-lg border p-3">
          <p className="font-bold">{h.vocab_lists?.title}</p>
          <p className="text-sm text-muted-foreground">Pour {fmt(h.due_at)}{h.instructions ? ` · ${h.instructions}` : ""}</p>
          {!progressError && <p role="status">Chargement du suivi…</p>}
        </div>;
        const words = hwWords(h);
        const targets = homeworkTargets(students, h.student_ids);
        const st = targets.map((s) => ({ s, r: hwStatus(h, progress.rev.filter((x) => x.student_id === s.id)) }));
        const doneN = st.filter((x) => x.r.done).length;
        const late = new Date(h.due_at).getTime() < Date.now();
        const rule = st[0]?.r.parts ?? homeworkStatus(words, [], h.created_at, h.due_at, h.requirements).parts;
        const secs = (id: string) => progress.time.get(`${h.id}:${id}`) ?? 0;
        const timed = targets.map((s) => secs(s.id)).filter((x) => x > 0);
        const avg = timed.length ? timed.reduce((a, b) => a + b, 0) / timed.length : 0;
        return (
          <div key={h.id} className="rounded-lg border p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-bold">{h.vocab_lists?.title} <span className="text-sm font-normal text-muted-foreground">· {words.length} mot{words.length > 1 ? "s" : ""}</span></p>
                <p className="text-sm text-muted-foreground">Pour {fmt(h.due_at)}{late ? " · terminé" : ""}{h.instructions ? ` · ${h.instructions}` : ""}</p>
                <p className="text-xs text-muted-foreground">{rule.map((p) => `${p.label} ${Math.round(p.rate * 100)} %`).join(" · ")}</p>
                {h.student_ids && <p className="text-sm font-semibold">👤 Devoir individuel : {targets.map((s) => s.full_name || "—").join(", ") || "aucun élève de la classe actuelle"}</p>}
                <p className="text-sm font-semibold">{doneN}/{targets.length} élève{targets.length > 1 ? "s ont" : " a"} fait le devoir{avg ? ` · Temps moyen : ${formatDuration(avg)}` : ""}</p>
              </div>
              <div className="flex flex-wrap gap-1">
                <Button size="sm" variant="outline" onClick={() => exportCsv(h.vocab_lists?.title ?? "devoir", h.due_at, st.map((x) => ({ ...x, seconds: secs(x.s.id) })))}>⬇️ Excel / CSV</Button>
                <Button size="sm" variant="outline" onClick={() => { setDup(dup === h.id ? null : h.id); }}>📋 Dupliquer</Button>
                <Button size="sm" variant="outline" onClick={() => archive(h.id, !h.archived_at)}>{h.archived_at ? "Restaurer" : "🗄️ Archiver"}</Button>
                <Button size="sm" variant="ghost" onClick={() => remove(h.id)}>Supprimer</Button>
              </div>
              {dup === h.id && (
                <form onSubmit={(e) => { e.preventDefault(); void duplicate(h, new FormData(e.currentTarget)); }} className="flex w-full flex-wrap items-end gap-2 rounded-md bg-secondary p-2 text-sm">
                  <label>Vers la classe
                    <select name="cls" required className="mt-1 block h-9 rounded-md border border-input bg-background px-2">
                      <option value="">Choisir…</option>
                    {data?.classes.filter((c) => c.id !== classId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </label>
                  <label>Date limite
                    <Input name="due" type="datetime-local" required defaultValue={toLocalInput(h.due_at)} className="mt-1 h-9" />
                  </label>
                  {h.student_ids && <p className="w-full text-xs text-muted-foreground">La copie sera donnée à toute la classe choisie.</p>}
                  <p className="w-full text-xs text-muted-foreground">Seuils copiés à l'identique : {homeworkStatus(hwWords(h), [], h.created_at, h.due_at, h.requirements).parts.map((p) => `${p.label} ${Math.round(p.rate * 100)} %`).join(" · ")}</p>
                  <Button size="sm" type="submit">Dupliquer</Button>
                  {data && data.classes.length < 2 && <p className="w-full text-xs text-muted-foreground">Tu n'as pas d'autre classe pour l'instant.</p>}
                </form>
              )}
            </div>
            <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
              {st.map(({ s, r }) => (
                <li key={s.id} className="flex justify-between gap-2 rounded bg-secondary px-2 py-1">
                  <span>{s.full_name || "—"}</span>
                  <span className={r.done ? "font-semibold text-success" : "text-right text-muted-foreground"}>{r.done ? (r.late ? "Fait en retard ✅" : "Fait ✅") : `${late ? "Non fait" : "À faire"} · ${partsText(r.parts)}`} · ⏱️ {formatDuration(secs(s.id))}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {data && data.hw.length === 0 && <p className="text-sm text-muted-foreground">Aucun devoir pour l'instant.</p>}
    </section>
  );
}

/** Student's recent homework with completion status (shared by home widgets). */
export function myHomeworksQuery(studentId: string, classId: string) {
  return {
    queryKey: ["my-homeworks", classId, studentId],
    queryFn: async () => {
      const since = new Date(Date.now() - 2 * 86400000).toISOString();
      const hw = homeworksForStudent(((await supabase.from("homeworks").select(HW_SELECT).eq("class_id", classId).is("archived_at", null).gte("due_at", since).order("due_at")).data ?? []) as unknown as Hw[], studentId);
      const oldest = hw.reduce<string | null>((m, h) => (!m || h.created_at < m ? h.created_at : m), null);
      const rev = oldest ? await fetchReviewHistory((table, from, to) => supabase.from(table).select("word_id, created_at, mode, correct, homework_id").eq("student_id", studentId).gte("created_at", oldest).order("created_at").order("id").range(from, to)) : [];
      return hw.map((h) => {
        const ws = new Set(hwWords(h));
        // Any answer (even wrong) on a homework word since assignment means the homework is started.
        const started = rev.some((x) => ws.has(x.word_id) && x.created_at >= h.created_at);
        return { h, started, r: hwStatus(h, rev) };
      });
    },
  };
}

/** True while at least one homework is still to do (not done, not past due). */
export function hasPendingHomework(items: { h: { due_at: string }; r: { done: boolean } }[], now = Date.now()): boolean {
  return items.some(({ h, r }) => !r.done && new Date(h.due_at).getTime() >= now);
}

/** Student: upcoming homework shown at the top of the home page. */
export function StudentHomework({ studentId, classId }: { studentId: string; classId: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  const { data } = useQuery(myHomeworksQuery(studentId, classId));
  if (!data?.length) return null;
  // `now` ticks every 30 s (see hook above) so the countdown stays live.
  return (
    <section className="space-y-3">
      {data.map(({ h, r, started }) => {
        const late = new Date(h.due_at).getTime() < Date.now();
        const cd = dueCountdown(h.due_at, now);
        const badge = { late: "bg-destructive text-destructive-foreground", urgent: "bg-destructive text-destructive-foreground animate-pulse", soon: "bg-accent text-accent-foreground", ok: "bg-secondary text-secondary-foreground" }[cd.level];
        return (
          <div key={h.id} className={`word-card flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between ${r.done ? "border-success" : cd.level === "urgent" || cd.level === "late" ? "border-destructive" : "border-accent"} border-2`}>
            <div>
              <span className={`mb-2 inline-block rounded-full px-3 py-1 text-sm font-bold ${r.done ? "bg-success text-success-foreground" : badge}`}>{r.done && cd.level !== "late" ? `✅ Fait · ${cd.label.replace(/^\S+\s/, "")}` : cd.label}</span>
              <p className="text-sm font-semibold">{r.done ? (r.late ? "✅ Devoir validé en retard, bravo !" : "✅ Devoir validé, bravo !") : late ? "⌛ Devoir en retard" : `📌 Devoir à faire pour ${fmt(h.due_at)}`}</p>
              <p className="text-xl font-bold">{h.vocab_lists?.title} <span className="text-sm font-normal">· {r.total} mot{r.total > 1 ? "s" : ""}</span></p>
              {h.instructions && <p className="text-sm">{h.instructions}</p>}
              {!r.done && <>
                {r.parts.map((part) => <div key={part.key}>
                  <p className="text-sm text-muted-foreground">{partsText([part])}</p>
                  <HomeworkDirectionProgress part={part} />
                </div>)}
              </>}
            </div>
            {!r.done && <Button asChild size="lg"><Link to="/eleve/reviser/$listId" params={{ listId: h.list_id }} search={{ devoir: h.id, ...(nextHomeworkMode(r.parts) ? { exo: nextHomeworkMode(r.parts) as "choice" } : {}) }}>{started || r.parts.some((p) => p.got > 0) ? "Continuer mon devoir" : "Commencer le devoir"}</Link></Button>}
          </div>
        );
      })}
    </section>
  );
}

/** Student: daily streak ("série") with a flame. */
export function StudentStreak({ studentId }: { studentId: string }) {
  const { data } = useQuery(streakQuery(studentId));
  if (!data) return null;
  const msg = data.days === 0 ? `Fais tes ${DAILY_GOAL} mots aujourd'hui pour allumer ta flamme !` : data.today ? "Objectif du jour atteint. Reviens demain pour entretenir ta flamme !" : `Fais tes ${DAILY_GOAL} mots aujourd'hui pour garder ta série !`;
  return (
    <section className="word-card flex items-center gap-4 border-2 border-accent p-4">
      <span aria-hidden className={`text-4xl ${data.days ? "" : "opacity-30 grayscale"}`}>🔥</span>
      <div>
        <p className="text-xl font-bold">Série : {data.days} jour{data.days > 1 ? "s" : ""}</p>
        <p className="text-sm text-muted-foreground">{msg}</p>
      </div>
    </section>
  );
}

/** Coach message: what matters most right now (urgent homework first, then the daily flame). */
export function coachMessage(
  items: { h: { due_at: string; vocab_lists: { title: string } | null }; r: { done: boolean; parts: { key: string; got: number; need: number; covered?: number; total?: number }[] } }[],
  streak: { days: number; today: boolean } | undefined,
  now: number = Date.now(),
): string {
  const todo = items.filter((x) => !x.r.done).sort((a, b) => a.h.due_at.localeCompare(b.h.due_at));
  const first = todo[0];
  if (first) {
    const title = first.h.vocab_lists?.title ?? "ton devoir";
    const left = first.r.parts.filter((p) => nextHomeworkMode([p]) !== null).length;
    const ex = `${left} exercice${left > 1 ? "s" : ""} à terminer`;
    const ms = new Date(first.h.due_at).getTime() - now;
    if (ms <= 0) return `Ton devoir « ${title} » est en retard : il te reste ${ex}. Tu peux encore le rattraper !`;
    if (ms < 86400000) return `Vite ! Ton devoir « ${title} » est pour bientôt : il te reste ${ex}.`;
    const started = first.r.parts.some((p) => p.got > 0);
    return started ? `Continue ton devoir « ${title} » : plus que ${ex}, tu y es presque !` : `Un nouveau devoir t'attend : « ${title} ». Commence-le dès maintenant !`;
  }
  if (streak?.today) return `Devoirs à jour et flamme allumée, bravo ! Tu peux jouer ou t'entraîner librement.`;
  if (streak && streak.days > 0) return `Devoirs à jour ! Fais tes ${DAILY_GOAL} mots du jour pour garder ta série de ${streak.days} jour${streak.days > 1 ? "s" : ""} 🔥`;
  return `Devoirs à jour ! Fais tes ${DAILY_GOAL} mots du jour pour allumer ta flamme 🔥`;
}

/** Student: mascot with a speech bubble and a compact flame, at the top of the home page. */
export function StudentCoach({ studentId, classId, onPlayDuel }: { studentId: string; classId: string; onPlayDuel: (id: string) => void }) {
  const { data: hw } = useQuery(myHomeworksQuery(studentId, classId));
  const { data: duels } = useQuery(myDuelsQuery);
  const pending = pendingDuels(duels ?? []);
  const firstDuel = pending[0];
  const { data: streak } = useQuery(streakQuery(studentId));
  const { data: outfit } = useQuery({
    queryKey: ["outfit", studentId],
    queryFn: async () => (await supabase.from("profiles").select("outfit").eq("id", studentId).single()).data?.outfit ?? {},
  });
  const msg = hw ? coachMessage(hw, streak) : "Chargement…";
  return (
    <section className="word-card flex items-center gap-4 border-2 border-accent p-4">
      <a href="#vestiaire" aria-label="Habiller ma mascotte" className="shrink-0 transition-transform hover:scale-105"><Avatar outfit={outfit} size={64} /></a>
      <div className="relative min-w-0 flex-1 rounded-2xl bg-secondary p-3 text-secondary-foreground">
        <span aria-hidden className="absolute -left-2 top-1/2 h-4 w-4 -translate-y-1/2 rotate-45 bg-secondary" />
        <p className="relative font-semibold">{msg}</p>
        {firstDuel && <Button size="sm" variant="outline" className="relative mt-2 h-auto w-full whitespace-normal border-2 border-primary bg-accent py-2 text-left" onClick={() => onPlayDuel(firstDuel.duel_id)}>
          ⚔️ {pending.length > 1 ? `${pending.length} duels t’attendent` : `${firstDuel.opponent} t’attend en duel`} · {firstDuel.my_idx > 0 ? "Continuer" : "Jouer"}
        </Button>}
      </div>
      {streak && (
        <div className="shrink-0 text-center" title={`Série de ${streak.days} jour${streak.days > 1 ? "s" : ""}`}>
          <span aria-hidden className={`block text-3xl ${streak.days ? "" : "opacity-30 grayscale"}`}>🔥</span>
          <span className="text-sm font-bold">{streak.days} j</span>
        </div>
      )}
    </section>
  );
}

export function streakQuery(studentId: string) {
  return {
    queryKey: ["streak", studentId],
    queryFn: async () => {
      const since = new Date(Date.now() - 400 * 86400000).toISOString();
      const [rv, mg] = await Promise.all([
        fetchAllReviews((from, to) => supabase.from("reviews").select("created_at").eq("student_id", studentId).gte("created_at", since).order("created_at").order("id").range(from, to)),
        supabase.from("match_games").select("created_at, pairs").eq("student_id", studentId).gte("created_at", since).limit(5000),
      ]);
      // Each matched pair in the game counts as one answer toward the daily flame.
      const dates = rv.map((x) => x.created_at);
      for (const g of mg.data ?? []) for (let i = 0; i < g.pairs; i++) dates.push(g.created_at);
      return computeStreak(dates, new Date());
    },
  };
}

/** Student: trophy shelf; unlocked badges in colour, others greyed out with their rule. */
export function StudentBadges({ studentId, classId }: { studentId: string; classId: string }) {
  const { data } = useQuery({
    queryKey: ["badges", studentId, classId],
    queryFn: async () => {
      const [rv, la, hwRes, tg, ms] = await Promise.all([
        fetchAllReviews((from, to) => supabase.from("reviews").select("word_id, created_at, mode, correct, error_type, homework_id").eq("student_id", studentId).order("created_at").order("id").range(from, to)),
        supabase.from("list_assignments").select("list_id, vocab_lists(words(id, german))").eq("class_id", classId),
        supabase.from("homeworks").select(HW_SELECT).eq("class_id", classId),
        supabase.from("tetris_games").select("score").eq("student_id", studentId).order("score", { ascending: false }).limit(1),
        supabase.from("match_sessions").select("best_run").eq("student_id", studentId).order("best_run", { ascending: false }).limit(1),
      ]);
      const germanById = new Map<string, string>();
      for (const a of la.data ?? []) for (const w of (a.vocab_lists as { words: { id: string; german: string }[] } | null)?.words ?? []) germanById.set(w.id, w.german);
      const archived = await fetchAllReviews((from, to) => supabase.from("deleted_word_reviews").select("word_id, created_at, mode, correct, homework_id").eq("student_id", studentId).order("created_at").order("id").range(from, to));
      const homeworkReviews = [...rv, ...archived];
      const hws = homeworksForStudent((hwRes.data ?? []) as unknown as Hw[], studentId);
      // Ponctuel: the homework was already complete using only answers given 24 h before the deadline.
      const earlyHomeworks = hws.filter((h) => {
        const limit = new Date(new Date(h.due_at).getTime() - 86400000).toISOString();
        return hwStatus(h, homeworkReviews.filter((x) => x.created_at <= limit)).done;
      }).length;
      const badges = computeBadges({ reviews: rv, germanById, earlyHomeworks, bestTetris: 0, bestMatchRun: ms.data?.[0]?.best_run ?? 0 });
      const seen = new Set(rv.map((x) => x.word_id));
      const lists = (la.data ?? []).map((a) => ((a.vocab_lists as { words: { id: string }[] } | null)?.words ?? []).map((w) => w.id));
      const sorted = [...hws].sort((a, b) => a.due_at.localeCompare(b.due_at));
      const status = sorted.map((h) => ({ done: hwStatus(h, homeworkReviews).done, onTime: hwStatus(h, homeworkReviews.filter((x) => x.created_at <= h.due_at)).done }));
      const duels = (await supabase.rpc("my_duels")).data ?? [];
      const stats: WardrobeStats = {
        badges,
        reviews: rv.length,
        homeworksDone: status.filter((x) => x.done).length,
        onTimeRun: longestRun(status.filter((_, i) => sorted[i]!.due_at < new Date().toISOString() || status[i]!.onTime).map((x) => x.onTime)),
        duelWins: duels.filter((d) => d.my_finished && d.opp_finished && (d.my_score > d.opp_score || (d.my_score === d.opp_score && d.my_ms < d.opp_ms))).length,
        masteredLists: lists.filter((ws) => isMasteredList(ws, rv)).length,
        distinctLists: lists.filter((ws) => ws.some((id) => seen.has(id))).length,
      };
      return { badges, stats };
    },
  });
  if (!data) return null;
  const { badges, stats } = data;
  const won = badges.filter((b) => b.level > 0).length;
  return (
    <>
    <Wardrobe studentId={studentId} stats={stats} />
    <section className="space-y-3">
      <h2 className="text-2xl font-bold">Mes trophées <span className="text-base font-normal text-muted-foreground">{won}/{badges.length}</span></h2>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
        {badges.map((b) => {
          const next = b.levels.find((l) => b.value < l);
          return (
            <div key={b.id} title={b.rule} className={`word-card p-2 text-center ${b.level ? "border-2 border-accent" : "opacity-60"}`}>
              <div aria-hidden className={`text-2xl ${b.level ? "" : "grayscale"}`}>{b.icon}</div>
              <p className="text-xs font-bold leading-tight">{b.name}{b.levels.length > 1 && b.level > 0 ? ` · ${b.level}` : ""}</p>
              {next !== undefined && b.levels.length > 0 && next > 1 && <p className="text-[11px] text-muted-foreground">{Math.min(b.value, next)}/{next}</p>}
              {b.level > 0 && next === undefined && <p className="text-[11px] font-semibold text-success">✓</p>}
            </div>
          );
        })}
      </div>
    </section>
    </>
  );
}
