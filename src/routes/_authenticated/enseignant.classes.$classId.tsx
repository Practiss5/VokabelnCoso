import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { GermanWord } from "@/components/GermanWord";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/AppShell";
import { TeacherOnly } from "@/components/TeacherOnly";
import { Button } from "@/components/ui/button";
import { ERROR_LABELS } from "@/lib/vocab";
import { TeacherHomework } from "@/components/Homework";
import { StudentCodes } from "@/components/StudentCodes";
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from "@/components/ui/collapsible";
import { formatDuration } from "@/lib/study-time";
import { compareStudentLabels } from "@/lib/utils";
import { useState } from "react";

export const Route = createFileRoute("/_authenticated/enseignant/classes/$classId")({
  head: () => ({ meta: [{ title: "Classe — Vocabulaire Allemand" }, { name: "description", content: "Progrès des élèves de la classe." }, { property: "og:title", content: "Classe — Vocabulaire Allemand" }, { property: "og:description", content: "Progrès des élèves de la classe." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => (
    <AppShell>
      <TeacherOnly>
        <ClassPage />
      </TeacherOnly>
    </AppShell>
  ),
});

function ClassPage() {
  const { classId } = Route.useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [studentsOpen, setStudentsOpen] = useState(false);
  const { data, error, refetch } = useQuery({
    queryKey: ["class", classId],
    staleTime: 30_000,
    queryFn: async () => {
      const [cls, students, lists, codes] = await Promise.all([
        supabase.from("classes").select("id, name, join_code, duels_enabled").eq("id", classId).single(),
        supabase.from("profiles").select("id, full_name").eq("class_id", classId).order("id"),
        supabase.from("list_assignments").select("vocab_lists(id, title)").eq("class_id", classId),
        supabase.from("student_codes").select("student_id, label").eq("class_id", classId),
      ]);
      for (const result of [cls, students, lists, codes]) if (result.error) throw result.error;
      if (!cls.data) throw new Error("Classe introuvable");
      const labels = new Map((codes.data ?? []).map(c => [c.student_id, c.label]));
      const rows = (students.data ?? []).map(s => ({ ...s, label: labels.get(s.id) ?? "" }))
        .sort((a, b) => compareStudentLabels(a.label || a.full_name || "", b.label || b.full_name || ""));
      return { cls: cls.data, rows, lists: (lists.data ?? []).flatMap(l => l.vocab_lists ? [l.vocab_lists] : []) };
    },
  });

  const stats = useQuery({
    queryKey: ["class", classId, "statistics"],
    enabled: !!data && studentsOpen,
    staleTime: 60_000,
    queryFn: async () => {
      const result = await supabase.rpc("class_statistics_summary", { _class: classId });
      if (result.error) throw result.error;
      return result.data as unknown as {
        rows: { id: string; total: number; rate: number | null; seen: number; mastered: number; last: string | null; time: { list: string; seconds: number }[] }[];
        hard: { id: string; german: string; french: string; ok: number; ko: number; students: number; errs: Record<string, number> }[];
      };
    },
  });
  const statisticsByStudent = new Map(stats.data?.rows.map(r => [r.id, r]));
  const rows = data?.rows.map(r => ({ ...r, ...(statisticsByStudent.get(r.id) ?? { total: 0, rate: null, seen: 0, mastered: 0, last: null, time: [] }) })) ?? [];

  async function remove() {
    if (!confirm("Supprimer cette classe ? Les élèves ne seront plus rattachés.")) return;
    const { error } = await supabase.from("classes").delete().eq("id", classId);
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["classes"] });
    navigate({ to: "/enseignant" });
  }

  async function purgeYear() {
    if (!confirm("Clôturer l'année ? Toute la progression des élèves de la classe sera effacée et leurs codes désactivés. Les listes, devoirs et la classe sont conservés.")) return;
    const { error } = await supabase.rpc("purge_class_data", { _class: classId });
    if (error) { toast.error(error.message); return; }
    toast.success("Année clôturée : progression effacée et codes désactivés.");
    qc.invalidateQueries({ queryKey: ["class", classId] });
    qc.invalidateQueries({ queryKey: ["student-codes", classId] });
  }

  async function toggleDuels() {
    if (!data) return;
    const next = !data.cls.duels_enabled;
    const { error } = await supabase.from("classes").update({ duels_enabled: next }).eq("id", classId);
    if (error) { toast.error(error.message); return; }
    toast.success(next ? "Duels activés pour cette classe." : "Duels désactivés pour cette classe.");
    qc.invalidateQueries({ queryKey: ["class", classId] });
  }

  const [timeList, setTimeList] = useState("");
  if (error && !data) return <div role="alert"><p>Impossible de charger la classe. Réessayez sans quitter la page.</p><Button onClick={() => void refetch()}>Réessayer</Button></div>;
  if (!data) return <p role="status">Chargement de la classe…</p>;
  return (
    <div className="space-y-6">
      <Link to="/enseignant" className="text-sm underline">← Retour</Link>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-4xl font-bold">{data.cls.name}</h1>
          <p className="mt-2">Code à donner aux élèves : <span className="rounded bg-accent px-2 py-1 font-mono text-lg font-bold">{data.cls.join_code}</span></p>
        </div>
        <div className="flex flex-wrap gap-2">
          <StudentCodes classId={classId} />
          <Button variant="outline" onClick={toggleDuels}>{data.cls.duels_enabled ? "⚔️ Désactiver les duels" : "⚔️ Activer les duels"}</Button>
          <Button asChild><Link to="/enseignant/quiz/$classId" params={{ classId }}>📺 Quiz au tableau</Link></Button>
          <Button variant="outline" asChild><Link to="/enseignant/bilan/$classId" params={{ classId }}>📄 Fiches bilan</Link></Button>
          <Button variant="outline" onClick={purgeYear}>🧹 Clôturer l'année</Button>
          <Button variant="destructive" onClick={remove}>Supprimer la classe</Button>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        Listes attribuées : {data.lists.length ? data.lists.map((l) => l.title).join(", ") : "aucune"}
      </p>
      <TeacherHomework classId={classId} students={data.rows.map((r) => ({ id: r.id, full_name: r.label || r.full_name }))} />
      <Collapsible open={studentsOpen} onOpenChange={setStudentsOpen} className="word-card p-0">
        <CollapsibleTrigger className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg p-4 text-left font-semibold focus-visible:outline-2 focus-visible:outline-ring">
          <span>📊 Suivi détaillé des élèves ({data.rows.length})</span><span aria-hidden="true">{studentsOpen ? "▴" : "▾"}</span>
        </CollapsibleTrigger>
        <CollapsibleContent>
          {stats.error && <div role="alert" className="p-4"><p>Impossible de charger le suivi. Les devoirs restent accessibles.</p><Button onClick={() => void stats.refetch()}>Réessayer le suivi</Button></div>}
          {!stats.data && !stats.error && <p role="status" className="p-4">Chargement du suivi…</p>}
          {stats.data && <>
      <section className="overflow-x-auto p-0">
        <label className="flex flex-wrap items-center gap-2 p-3 text-sm">Temps passé sur
          <select value={timeList} onChange={(e) => setTimeList(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2">
            <option value="">Tous les chapitres</option>
            {data.lists.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
          </select>
        </label>
        <table className="w-full text-sm">
          <thead className="bg-muted text-left">
            <tr><th className="p-3">Élève</th><th className="p-3">Réponses</th><th className="p-3">Réussite</th><th className="p-3">Mots vus</th><th className="p-3">Maîtrisés</th><th className="p-3">Temps</th><th className="p-3">Dernière révision</th></tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="p-3 font-medium">{r.label || r.full_name || "—"}</td>
                <td className="p-3">{r.total}</td>
                <td className="p-3">{r.rate === null ? "—" : `${r.rate} %`}</td>
                <td className="p-3">{r.seen}</td>
                <td className="p-3">{r.mastered}</td>
                <td className="p-3">{formatDuration(r.time.filter((t) => !timeList || t.list === timeList).reduce((a, t) => a + t.seconds, 0))}</td>
                <td className="p-3">{r.last ? new Date(r.last).toLocaleString("fr-FR") : "—"}</td>
              </tr>
            ))}
            {data.rows.length === 0 && <tr><td colSpan={7} className="p-4 text-muted-foreground">Aucun élève. Donnez-leur le code de classe pour s'inscrire.</td></tr>}
          </tbody>
        </table>
      </section>
      <section className="word-card overflow-x-auto p-0">
        <h2 className="p-4 pb-0 text-xl font-bold">Mots les plus difficiles</h2>
        <table className="mt-3 w-full text-sm">
          <thead className="bg-muted text-left">
            <tr><th className="p-3">Mot</th><th className="p-3">Erreurs</th><th className="p-3">Réussite</th><th className="p-3">Élèves en difficulté</th><th className="p-3">Erreur la plus fréquente</th></tr>
          </thead>
          <tbody className="divide-y">
            {stats.data.hard.map((w) => {
              const top = Object.entries(w.errs).sort((a, b) => b[1] - a[1])[0];
              return (
                <tr key={w.id}>
                  <td className="p-3"><b><GermanWord text={w.german} /></b> <span className="text-muted-foreground">— {w.french}</span></td>
                  <td className="p-3">{w.ko}</td>
                  <td className="p-3">{Math.round((w.ok / (w.ok + w.ko)) * 100)} %</td>
                  <td className="p-3">{w.students}</td>
                  <td className="p-3">{top ? ERROR_LABELS[top[0]] ?? top[0] : "—"}</td>
                </tr>
              );
            })}
            {stats.data.hard.length === 0 && <tr><td colSpan={5} className="p-4 text-muted-foreground">Pas encore d'erreurs enregistrées.</td></tr>}
          </tbody>
        </table>
      </section>
          </>}
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
