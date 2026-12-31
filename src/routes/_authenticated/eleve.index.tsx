import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { AudioLines, Blocks, CreditCard, Headphones, ListChecks, Mic, PencilLine, Puzzle, Zap, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { meQuery } from "@/lib/session";
import { DAILY_GOAL, isMastered, REASON_LABELS } from "@/lib/vocab";
import { dailyQuery } from "@/lib/daily";
import { AppShell } from "@/components/AppShell";
import { hasPendingHomework, myHomeworksQuery, StudentBadges, StudentCoach, StudentHomework } from "@/components/Homework";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StudentDuels } from "@/components/Duels";
import { StudentQuiz } from "@/components/ClassQuiz";
import { selectTrainingList, trainingListsQuery } from "@/lib/training-lists";

export const Route = createFileRoute("/_authenticated/eleve/")({
  head: () => ({ meta: [{ title: "Mes révisions — Vocabulaire Allemand" }, { name: "description", content: "Séance du jour, entraînements et listes à réviser." }, { property: "og:title", content: "Mes révisions — Vocabulaire Allemand" }, { property: "og:description", content: "Séance du jour, entraînements et listes à réviser." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => (
    <AppShell>
      <StudentHome />
    </AppShell>
  ),
});

function StudentHome() {
  const { data: me } = useSuspenseQuery(meQuery);
  const [playingDuel, setPlayingDuel] = useState<string | null>(null);
  function playDuel(id: string) {
    setPlayingDuel(id);
    requestAnimationFrame(() => document.getElementById("duels")?.scrollIntoView({ block: "start" }));
  }
  if (!me?.classId) return <JoinClass />;
  return (
    <div className="space-y-10">
      <div className="space-y-4">
        <div>
          <p className="text-sm text-muted-foreground">Hallo{me.fullName ? `, ${me.fullName}` : ""} !</p>
          <h1 className="text-4xl font-bold">Aujourd'hui</h1>
        </div>
        <StudentCoach studentId={me.id} classId={me.classId} onPlayDuel={playDuel} />
        <StudentQuiz />
        <StudentHomework studentId={me.id} classId={me.classId} />
        <DailyIfNoHomework studentId={me.id} classId={me.classId} />
      </div>
      <ChooseStep playingDuel={playingDuel} onPlayingChange={setPlayingDuel} />
      <section className="space-y-4">
        <h2 className="text-2xl font-bold">Mes listes</h2>
        <MyLists />
      </section>
      <StudentBadges studentId={me.id} classId={me.classId} />
    </div>
  );
}

/** Hides the daily session while homework is still to do, so students do their homework first. */
function DailyIfNoHomework({ studentId, classId }: { studentId: string; classId: string }) {
  const { data } = useQuery(myHomeworksQuery(studentId, classId));
  if (!data || hasPendingHomework(data)) return null;
  return <DailyCard />;
}

function JoinClass() {
  return (
    <section className="word-card mx-auto max-w-md space-y-4 p-6">
      <h1 className="text-3xl font-bold">Rejoindre ma classe</h1>
      <p className="text-muted-foreground">Demande à ton enseignant ton code personnel de 8 caractères. Déconnecte-toi, puis utilise ce code dans l’onglet Élève de la page de connexion. Le code collectif ne permet plus de rejoindre une classe.</p>
    </section>
  );
}

function DailyCard() {
  const { data: me } = useSuspenseQuery(meQuery);
  const { data: lists } = useQuery(trainingListsQuery(me?.classId ?? ""));
  const [chosenList, setChosenList] = useState<string>();
  const listId = selectTrainingList(lists ?? [], chosenList);
  const { data } = useQuery({ ...dailyQuery(me?.id ?? "", me?.classId ?? "", listId), enabled: Boolean(me?.classId && lists) });
  if (!data) return <div className="word-card p-6">Chargement…</div>;
  // Goal adapts to small lists: DAILY_GOAL answers minimum, no daily cap.
  const goal = DAILY_GOAL;
  const pct = Math.min(100, Math.round((data.doneToday / goal) * 100));
  const counts = data.items.reduce<Record<string, number>>((m, i) => ({ ...m, [i.reason]: (m[i.reason] ?? 0) + 1 }), {});
  const minutes = Math.max(5, Math.min(10, Math.round(data.items.length * 0.7)));
  return (
    <section className="word-card space-y-4 p-6">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold">Ma séance du jour</h2>
          <p className="text-sm text-muted-foreground">
            {data.items.length ? `${data.items.length} mots choisis pour vous · environ ${minutes} min` : "Aucun mot à proposer pour l'instant."}
          </p>
        </div>
        {data.items.length > 0 && (
          <Button asChild size="lg" className="mt-3 sm:mt-0"><Link to="/eleve/seance" search={listId ? { listId } : {}}>{pct >= 100 ? "Encore une séance" : "Commencer"}</Link></Button>
        )}
      </div>
      <TrainingListChoice id="daily-list" lists={lists} listId={listId} onChange={setChosenList} />
      {data.items.length > 0 && (
        <div className="flex flex-wrap gap-2 text-sm">
          {(["overdue", "fragile", "recent", "new"] as const).filter((r) => counts[r]).map((r) => (
            <span key={r} className="rounded-full bg-secondary px-3 py-1">{REASON_LABELS[r]} : <b>{counts[r]}</b></span>
          ))}
        </div>
      )}
      <div>
        <div className="flex justify-between text-sm"><span>Objectif du jour</span><span className="font-semibold">{data.doneToday}/{goal} réponses</span></div>
        <div className="mt-1 h-3 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-accent transition-all" style={{ width: `${pct}%` }} />
        </div>
        {pct >= 100 && <p className="mt-1 text-sm font-semibold text-success">Objectif atteint, bravo ! ✓</p>}
      </div>
    </section>
  );
}

function MyLists() {
  const { data: me } = useSuspenseQuery(meQuery);
  const { data } = useQuery({
    queryKey: ["my-lists"],
    queryFn: async () => {
      const { data: a } = await supabase.from("list_assignments").select("vocab_lists(id, title, words(id))").eq("class_id", me!.classId!);
      const { data: prog } = await supabase.from("word_progress").select("word_id, due_at, repetitions").eq("student_id", me!.id);
      const { data: skills } = await supabase.from("skill_progress").select("word_id, skill, step").eq("student_id", me!.id);
      const pm = new Map((prog ?? []).map((p) => [p.word_id, p]));
      const now = Date.now();
      return (a ?? []).map((x) => x.vocab_lists).filter(Boolean).map((l) => {
        const words = l!.words as { id: string }[];
        const due = words.filter((w) => { const p = pm.get(w.id); return !p || new Date(p.due_at).getTime() <= now; }).length;
        let mastered = 0, almost = 0, learning = 0;
        for (const w of words) {
          const ws = (skills ?? []).filter((s) => s.word_id === w.id);
          const p = pm.get(w.id);
          if (isMastered(ws)) mastered++;
          else if ((p?.repetitions ?? 0) >= 2) almost++;
          else if (p || ws.length) learning++;
        }
        const fresh = words.length - mastered - almost - learning;
        return { id: l!.id, title: l!.title, total: words.length, due, mastered, almost, learning, fresh };
      });
    },
  });
  if (!data) return <p>Chargement…</p>;
  if (!data.length) return <p className="rounded-lg bg-secondary p-4">Aucune liste attribuée à votre classe pour l'instant.</p>;
  return (
    <div className="grid grid-cols-2 gap-2 sm:gap-3">
      {data.map((l) => (
        <Link key={l.id} to="/eleve/reviser/$listId" params={{ listId: l.id }} className="@container block min-w-0 rounded-lg border bg-card p-3 text-card-foreground transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
          <h3 className="break-words text-base font-bold leading-snug">{l.title}</h3>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs">
            <span className="text-muted-foreground">{l.total} mots</span>
            <span className="font-semibold">{l.due > 0 ? `${l.due} à réviser` : "À jour ✓"}</span>
          </div>
          <MasteryGauge l={l} />
        </Link>
      ))}
    </div>
  );
}

function MasteryGauge({ l }: { l: { total: number; fresh: number; learning: number; almost: number; mastered: number } }) {
  const segs = [
    { n: l.fresh, label: "À découvrir", cls: "bg-muted-foreground" },
    { n: l.learning, label: "En apprentissage", cls: "bg-accent" },
    { n: l.almost, label: "Presque acquis", cls: "bg-primary" },
    { n: l.mastered, label: "Maîtrisé", cls: "bg-success" },
  ];
  const summary = segs.map((s) => `${s.n} ${s.label.toLowerCase()}`).join(" · ");
  return (
    <div className="mt-2 grid grid-cols-1 gap-1 @min-[18rem]:grid-cols-2 @min-[30rem]:grid-cols-4" role="img" aria-label={summary}>
      {segs.map((s) => (
        <div key={s.label} className="relative min-w-0 overflow-hidden rounded-sm bg-muted px-1.5 py-1" title={`${s.label} : ${s.n} / ${l.total} mots`}>
          <div aria-hidden="true" className={`absolute inset-y-0 left-0 opacity-25 ${s.cls}`} style={{ width: `${l.total > 0 ? (s.n / l.total) * 100 : 0}%` }} />
          <span aria-hidden="true" className="relative flex items-start justify-between gap-1 text-xs leading-tight">
            <span className="min-w-0 break-words">{s.label}</span>
            <b className="shrink-0 tabular-nums">{s.n}</b>
          </span>
          <div aria-hidden="true" className={`absolute inset-x-0 bottom-0 h-0.5 ${s.cls}`} />
        </div>
      ))}
    </div>
  );
}

const STEPS = [
  { mode: "flashcard", title: "Cartes", icon: CreditCard },
  { mode: "choice", title: "QCM", icon: ListChecks },
  { mode: "speaking", title: "Prononciation", icon: Mic },
  { mode: "typing", title: "Écriture", icon: PencilLine },
  { mode: "context", title: "Phrases à trou", icon: Puzzle },
  { mode: "dictation", title: "Dictée", icon: Headphones },
  { mode: "listen", title: "QCM audio", icon: AudioLines },
] as const;

function TrainingListChoice({ id, lists, listId, onChange }: {
  id: string; lists: { id: string; title: string }[] | undefined; listId: string | undefined; onChange: (id: string) => void;
}) {
  return <div className="max-w-lg space-y-2">
    <label htmlFor={id} className="text-sm font-semibold">Liste de vocabulaire</label>
    <Select value={listId ?? ""} onValueChange={onChange} disabled={!lists?.length}>
      <SelectTrigger id={id}><SelectValue placeholder={lists ? "Aucune liste attribuée" : "Chargement…"} /></SelectTrigger>
      <SelectContent>{lists?.map((list) => <SelectItem key={list.id} value={list.id}>{list.title}</SelectItem>)}</SelectContent>
    </Select>
  </div>;
}

type Activity = { label: string; icon: LucideIcon; go: (listId: string) => void };

/** Lets the student pick an activity first, then the vocabulary list in a dialog. */
function ChooseStep({ playingDuel, onPlayingChange }: { playingDuel: string | null; onPlayingChange: (id: string | null) => void }) {
  const { data: me } = useSuspenseQuery(meQuery);
  const { data: lists } = useQuery(trainingListsQuery(me?.classId ?? ""));
  const navigate = useNavigate();
  const [pending, setPending] = useState<Activity | null>(null);
  const defaultList = selectTrainingList(lists ?? [], undefined);
  const card = "word-card flex min-h-16 min-w-0 items-center gap-2 p-3 text-left text-sm font-semibold leading-snug transition-colors hover:border-primary hover:bg-secondary/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:gap-3 sm:text-base";
  function open(a: Activity) {
    if (!lists?.length) { toast.info("Aucune liste attribuée à votre classe pour l'instant."); return; }
    if (lists.length === 1) a.go(lists[0]!.id); else setPending(a);
  }
  const learn: Activity[] = STEPS.map((s) => ({ label: s.title, icon: s.icon, go: (listId) => navigate({ to: "/eleve/seance", search: { mode: s.mode, listId } }) }));
  const games: Activity[] = [
    { label: "Cartes à relier", icon: Zap, go: (listId) => navigate({ to: "/eleve/reviser/$listId", params: { listId }, search: { jeu: true } }) },
    { label: "Wort-Tetris", icon: Blocks, go: (listId) => navigate({ to: "/eleve/reviser/$listId", params: { listId }, search: { tetris: true } }) },
  ];
  function activityButton(a: Activity) {
    return <button key={a.label} type="button" onClick={() => open(a)} className={card}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary" aria-hidden="true"><a.icon className="size-5" strokeWidth={1.8} /></span>
      <span className="min-w-0 break-words">{a.label}</span>
    </button>;
  }
  return (
    <section className="space-y-4">
      <h2 className="text-2xl font-bold">Choisir mon entraînement</h2>
      <h3 className="text-lg font-semibold text-muted-foreground">📚 Apprendre</h3>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {learn.map(activityButton)}
      </div>
      <h3 className="text-lg font-semibold text-muted-foreground">🎮 Jouer & défier</h3>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {games.map(activityButton)}
      </div>
      <Dialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{pending?.label} — quelle liste ?</DialogTitle>
            <DialogDescription>Choisis la liste de vocabulaire à travailler.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            {lists?.map((l) => (
              <Button key={l.id} variant={l.id === defaultList ? "default" : "outline"} className="h-auto justify-start whitespace-normal py-3 text-left text-base" onClick={() => { const a = pending; setPending(null); a?.go(l.id); }}>
                {l.title}{l.id === defaultList && <span className="ml-auto text-xs font-normal opacity-80">la plus récente</span>}
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      <StudentDuels listId={defaultList} playing={playingDuel} onPlayingChange={onPlayingChange} />
    </section>
  );
}
