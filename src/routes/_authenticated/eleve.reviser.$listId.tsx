import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { meQuery } from "@/lib/session";
import { buildHomeworkPractice, homeworkStatus, nextHomeworkMode, hasCloze, hwSession, orderQueue, type HwRequirements, type DailyMode, type Word } from "@/lib/vocab";
import { fetchReviewHistory } from "@/lib/review-history";
import { homeworkWordIds } from "@/lib/homework-words";
import { flushAnswers, pendingCount, unsentCount } from "@/lib/answer-queue";
import { ReviewSession, type SessionItem } from "@/components/ReviewSession";
import { MatchGame } from "@/components/MatchGame";
import { WortTetris } from "@/components/WortTetris";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { HomeworkDirectionProgress } from "@/components/HomeworkDirectionProgress";
import { useHomeworkTimer, useActiveHomework, useStudyTimer } from "@/lib/study-time";
import { requiresPlural } from "@/lib/noun-plural";

type Mode = "flashcard" | "choice" | "speaking" | "typing" | "context" | "dictation" | "listen" | "choice_de_fr" | "choice_fr_de" | "listen_de_fr" | "listen_fr_de";
const SKILL_OF_MODE = { flashcard: "recognition", choice: "translation", listen: "translation", speaking: "speaking", typing: "writing", context: "context", dictation: "writing" } as const;

export const Route = createFileRoute("/_authenticated/eleve/reviser/$listId")({
  validateSearch: (s: Record<string, unknown>): { jeu?: boolean; tetris?: boolean; devoir?: string; exo?: Mode } => ({
    ...(s['jeu'] === true || s['jeu'] === "true" ? { jeu: true } : {}),
    ...(s['tetris'] === true || s['tetris'] === "true" ? { tetris: true } : {}),
    ...(typeof s['devoir'] === "string" ? { devoir: s['devoir'] } : {}),
    ...(ALL_MODES.some((m) => m.id === s['exo']) ? { exo: s['exo'] as Mode } : {}),
  }),
  head: () => ({ meta: [{ title: "Réviser — Vocabulaire Allemand" }, { name: "description", content: "Séance de révision." }, { property: "og:title", content: "Réviser — Vocabulaire Allemand" }, { property: "og:description", content: "Séance de révision." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => (
    <AppShell>
      <Review />
    </AppShell>
  ),
});

const MODES: { id: Mode; title: string; desc: string }[] = [
  { id: "flashcard", title: "Cartes", desc: "Le mot allemand s'affiche : le connaissez-vous ?" },
  { id: "choice", title: "QCM", desc: "Choisissez la bonne traduction parmi quatre." },
  { id: "speaking", title: "Prononciation 🎙️", desc: "Le mot français s'affiche : dites-le en allemand, avec l'article." },
  { id: "typing", title: "Écriture", desc: "Écrivez le mot allemand à partir du français." },
  { id: "context", title: "Phrases à trou", desc: "Complétez une phrase allemande avec le bon mot." },
  { id: "dictation", title: "Dictée 🎧", desc: "Écoutez le mot allemand (sans le voir) et écrivez-le." },
  { id: "listen", title: "QCM audio 🔊", desc: "Écoutez et choisissez la bonne réponse parmi trois." },
];
// Exercises that exist only in homework (fixed direction).
const HW_ONLY: { id: Mode; title: string; desc: string }[] = [
  { id: "choice_de_fr", title: "QCM Allemand → Français", desc: "Le mot allemand s'affiche : choisissez la traduction française." },
  { id: "choice_fr_de", title: "QCM Français → Allemand", desc: "Le mot français s'affiche : choisissez le mot allemand." },
  { id: "listen_de_fr", title: "QCM audio Allemand → Français 🔊", desc: "Écoutez le mot allemand (sans le voir) et choisissez le français parmi trois." },
  { id: "listen_fr_de", title: "QCM audio Français → Allemand 🔊", desc: "Le mot français s'affiche : écoutez trois mots allemands et choisissez le bon." },
];
const ALL_MODES = [...MODES, ...HW_ONLY];

function Review() {
  const { listId } = Route.useParams();
  const { data: me } = useSuspenseQuery(meQuery);
  const [mode, setMode] = useState<Mode | null>(null);
  const [session, setSession] = useState<{ items: SessionItem[]; pool: Word[]; caughtUp: boolean } | null>(null);
  const [sessionNumber, setSessionNumber] = useState(0);
  const [title, setTitle] = useState("");
  const [matchWords, setMatchWords] = useState<{ id: string; german: string; french: string }[] | null>(null);
  const { devoir, exo } = Route.useSearch();
  const navigate = useNavigate();
  const active = useActiveHomework(listId, devoir);
  useHomeworkTimer(active.id);
  useStudyTimer("list", listId);
  // Homework: only its words and its required exercises.
  const [hw, setHw] = useState<{ word_ids: string[] | null; modes: Mode[]; req: HwRequirements | null; created_at: string; due_at: string; coverage: boolean } | null>(null);
  useEffect(() => {
    if (!devoir) { setHw(null); return; }
    void supabase.from("homeworks").select("word_ids, requirements, created_at, due_at, coverage_rule, archived_at").eq("id", devoir).eq("list_id", listId).maybeSingle().then(({ data, error }) => {
      if (!error && (!data || data.archived_at)) {
        toast.error("Ce devoir a été archivé par ton enseignant.");
        void navigate({ to: "/eleve" });
        return;
      }
      if (!data) return;
      const req = (data.requirements ?? null) as HwRequirements | null;
      setHw({ coverage: data.coverage_rule, word_ids: data.word_ids, req, created_at: data.created_at, due_at: data.due_at, modes: req ? ALL_MODES.map((m) => m.id).filter((id) => (req as Record<string, unknown>)[id] != null) : ["choice", "typing"] });
    });
  }, [devoir, listId, navigate]);
  // "Continuer mon devoir": open the first unfinished exercise directly, once the homework is loaded.
  const [autoStarted, setAutoStarted] = useState(false);
  useEffect(() => {
    if (exo && hw && !autoStarted && hw.modes.includes(exo)) { setAutoStarted(true); void start(exo); }
  }, [exo, hw]); // eslint-disable-line react-hooks/exhaustive-deps

  async function start(m: Mode) {
    if (!me || (devoir && !hw)) return;
    const sm = hw ? hwSession(m, hw.req) : { mode: m as DailyMode, dirs: [undefined] };
    const [list, words, prog] = await Promise.all([
      supabase.from("vocab_lists").select("title").eq("id", listId).single(),
      supabase.from("words").select("id, german, french, example_de, example_fr, audio_path").eq("list_id", listId),
      // Each mode schedules its own skill: a QCM success does not delay the writing review.
      supabase.from("skill_progress").select("word_id, due_at, step, wrong_count, correct_count")
         .eq("student_id", me.id).eq("skill", SKILL_OF_MODE[sm.mode as keyof typeof SKILL_OF_MODE] ?? "translation"),
    ]);
    if (list.error || !words.data?.length) { toast.error("Liste introuvable ou vide"); return; }
    const hwIds = new Set(homeworkWordIds(hw?.word_ids, words.data.map((w) => w.id)));
    const base = words.data.filter((w) => hwIds.has(w.id));
    const usable = m === "context" ? base.filter(hasCloze) : base;
    if (!usable.length) { toast.error("Cette liste n'a pas encore de phrases d'exemple."); return; }
    const progress = (prog.data ?? []).map((p) => ({ ...p, repetitions: p.step }));
    const { queue, caughtUp } = orderQueue(usable, progress, new Date());
    let items: SessionItem[] = sm.dirs.flatMap((dir) => queue.map((word) => ({ word, mode: sm.mode, dir })));
    if (hw) {
      try {
        const reviews = await fetchReviewHistory((table, from, to) => supabase.from(table).select("word_id, created_at, mode, correct, homework_id")
          .eq("student_id", me.id).gte("created_at", hw.created_at).order("created_at").order("id").range(from, to));
        items = buildHomeworkPractice(usable, reviews, m, hw.req, hw.created_at, hw.due_at, devoir, hw.coverage);
      } catch { toast.error("Impossible de charger la progression du devoir. Réessaie."); return; }
    }
    setTitle(list.data.title);
    setSession({ items, pool: words.data, caughtUp: !hw && caughtUp });
    setSessionNumber((n) => n + 1);
    setMode(m);
  }

  async function startMatch() {
    const { data } = await supabase.from("words").select("id, german, french").eq("list_id", listId);
    if (!data || data.length < 2) { toast.error("Il faut au moins 2 mots dans la liste."); return; }
    setMatchWords(data);
  }

  const { jeu, tetris: tetrisSearch } = Route.useSearch();
  const [tetris, setTetris] = useState(false);
  useEffect(() => { if (tetrisSearch) setTetris(true); }, [tetrisSearch]);
  useEffect(() => { if (jeu) void startMatch(); }, [jeu]); // eslint-disable-line react-hooks/exhaustive-deps

  if ((devoir && !hw) || active.loading) return <p role="status">Chargement des mots du devoir…</p>;

  if (tetris) return <WortTetris listId={listId} onQuit={() => setTetris(false)} />;
  if (matchWords) return <MatchGame listId={listId} words={matchWords} onQuit={() => setMatchWords(null)} />;

  if (!mode || !session)
    return (
      <div className="space-y-6">
        <Link to="/eleve" className="text-sm underline">← Mes listes</Link>
        <h1 className="text-4xl font-bold">{hw ? "Mon devoir" : "Choisir un mode"}</h1>
        {hw && <p className="text-sm text-muted-foreground">Fais chacun de ces exercices pour valider ton devoir{hw.word_ids?.length ? ` (${hw.word_ids.length} mots choisis par ton enseignant)` : ""}.</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          {(hw ? ALL_MODES.filter((m) => hw.modes.includes(m.id)).map((m) => m.id === "choice" && hwSession("choice", hw.req).dirs.length > 1 ? { ...m, title: "QCM mixte", desc: "Chaque mot dans les deux sens : allemand → français puis français → allemand." } : m) : MODES).map((m) => (
            <button key={m.id} onClick={() => start(m.id)} className="word-card p-5 text-left transition-transform hover:-translate-y-0.5">
              <h2 className="text-2xl font-bold">{m.title}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{m.desc}</p>
              {hw && devoir && me && <HwModeProgress modeId={m.id} studentId={me.id} homeworkId={devoir} listId={listId} sessionNumber={sessionNumber} hw={hw} />}
            </button>
          ))}
          {!hw && <>
          <button onClick={startMatch} className="word-card border-2 border-accent p-5 text-left transition-transform hover:-translate-y-0.5">
            <h2 className="text-2xl font-bold">Cartes à relier ⚡</h2>
            <p className="mt-2 text-sm text-muted-foreground">Reliez les paires sans vous tromper et battez le record de la classe. (Ne compte pas pour les devoirs.)</p>
          </button>
          <button onClick={() => setTetris(true)} className="word-card border-2 border-primary p-5 text-left transition-transform hover:-translate-y-0.5">
            <h2 className="text-2xl font-bold">Wort-Tetris 🧱</h2>
            <p className="mt-2 text-sm text-muted-foreground">Jeu d'arcade : traduction, prononciation, orthographe et boss. (Ne compte pas pour les devoirs.)</p>
          </button>
          </>}
        </div>
      </div>
    );

  return (
    <ReviewSession key={sessionNumber} title={title} {...(hw && devoir && mode ? { stepLabel: `Devoir · étape ${hw.modes.indexOf(mode) + 1}/${hw.modes.length} : ${ALL_MODES.find((m) => m.id === mode)?.title ?? ""}` } : {})} {...(hw && devoir ? { homeworkId: devoir } : active.id ? { homeworkId: active.id, homeworkWords: active.wordIds } : {})} pool={session.pool} onQuit={() => setMode(null)}
      items={session.items}
      requirePlural={hw ? requiresPlural(hw.req) : active.requirePlural}
      notice={session.caughtUp ? "Tout est à jour ! Entraînement libre sur les mots les plus proches de leur révision." : undefined}
      endActions={hw && devoir && me ? <HomeworkEndActions studentId={me.id} homeworkId={devoir} sessionNumber={sessionNumber} hw={hw}
        words={session.pool.filter((w) => !hw.word_ids?.length || hw.word_ids.includes(w.id))}
        onContinue={(m) => void start(m)} onChoose={() => setMode(null)} /> : <Button onClick={() => setMode(null)}>Choisir un autre mode</Button>} />
  );
}

/** Real progress under each exercise of "Mon devoir": "Écriture : 5/10 validés". */
function HwModeProgress({ modeId, studentId, homeworkId, listId, sessionNumber, hw }: {
  modeId: Mode; studentId: string; homeworkId: string; listId: string; sessionNumber: number;
  hw: { word_ids: string[] | null; created_at: string; due_at: string; req: HwRequirements | null; coverage: boolean };
}) {
  const { data } = useQuery({
    queryKey: ["homework-mode-progress", homeworkId, studentId, sessionNumber, hw],
    staleTime: 0, gcTime: 0, refetchOnMount: "always",
    queryFn: async () => {
      await flushAnswers();
      if (pendingCount(studentId)) return null;
      const [reviews, words] = await Promise.all([
        fetchReviewHistory((table, from, to) => supabase.from(table).select("word_id, created_at, mode, correct, homework_id")
          .eq("student_id", studentId).gte("created_at", hw.created_at).order("created_at").order("id").range(from, to)),
        supabase.from("words").select("id").eq("list_id", listId).then(({ data, error }) => { if (error) throw error; return (data ?? []).map((w) => w.id); }),
      ]);
      return homeworkStatus(hw.word_ids?.length ? hw.word_ids : words, reviews, hw.created_at, hw.due_at, hw.req, homeworkId, hw.coverage, words).parts;
    },
  });
  const part = data?.find((p) => p.key === modeId || (p.key === "qcm" && modeId === "choice") || (p.key === "writing" && modeId === "typing"));
  if (!part) return null;
  const got = part.covered !== undefined ? part.covered : part.got;
  const total = part.covered !== undefined ? part.total ?? 0 : part.need;
  const donePart = nextHomeworkMode([part]) === null;
  return <>
    <HomeworkDirectionProgress part={part} />
    <p className={`mt-2 text-sm font-semibold ${donePart ? "text-success" : "text-primary"}`}>{donePart ? "✅" : "👉"} {got}/{total} {part.directions?.length ? "mots validés dans les deux sens" : "validés"}{donePart ? "" : ` · encore ${total - got}`}</p>
  </>;
}

function HomeworkEndActions({ studentId, homeworkId, sessionNumber, hw, words, onContinue, onChoose }: {
  studentId: string; homeworkId: string; sessionNumber: number; hw: { word_ids: string[] | null; created_at: string; due_at: string; req: HwRequirements | null; coverage: boolean };
  words: Word[]; onContinue: (m: Mode) => void; onChoose: () => void;
}) {
  const [opening, setOpening] = useState(false);
  const { data, isPending, isFetching, error, refetch } = useQuery({
    queryKey: ["homework-continuation", homeworkId, studentId, sessionNumber, hw, words.map((w) => w.id)],
    staleTime: 0, gcTime: 0, refetchOnMount: "always", refetchInterval: 15000,
    queryFn: async () => {
      await flushAnswers();
      if (pendingCount(studentId)) return { pending: true, next: null, done: false, parts: [], unsent: 0 };
      const reviews = await fetchReviewHistory((table, from, to) => supabase.from(table).select("word_id, created_at, mode, correct, homework_id")
        .eq("student_id", studentId).gte("created_at", hw.created_at).order("created_at").order("id").range(from, to));
      const status = homeworkStatus(hw.word_ids?.length ? hw.word_ids : words.map((w) => w.id), reviews, hw.created_at, hw.due_at, hw.req, homeworkId, hw.coverage, words.map((w) => w.id));
      return { pending: false, next: nextHomeworkMode(status.parts), done: status.done, parts: status.parts, unsent: unsentCount(studentId) };
    },
  });
  return <>
    {!isFetching && !error && data?.parts.map((part) => <HomeworkDirectionProgress key={part.key} part={part} />)}
    {data?.done && !isFetching && !error ? <Button asChild><Link to="/eleve">Devoir terminé ! 🎉</Link></Button> :
      <Button disabled={isPending || opening || data?.pending} onClick={async () => {
        setOpening(true);
        try {
          const result = await refetch();
          if (result.error || !result.data || result.data.pending) return;
          const next = ALL_MODES.find((m) => m.id === result.data.next);
          if (next) onContinue(next.id);
        } finally { setOpening(false); }
      }}>{isPending ? "Vérification du devoir…" : data?.pending ? "Réponses en attente de connexion" : `Étape obligatoire suivante : ${ALL_MODES.find((m) => m.id === data?.next)?.title ?? "exercice"} →`}</Button>}
    {error && <p className="text-sm text-destructive">Progression indisponible. Réessaie avec le bouton Continuer.</p>}
    {!!data?.unsent && <p role="status" className="text-sm text-destructive">⚠️ {data.unsent} réponse{data.unsent > 1 ? "s gardées" : " gardée"} sur cet appareil {data.unsent > 1 ? "ne sont" : "n’est"} pas encore enregistrée{data.unsent > 1 ? "s" : ""}. Recharge la page pour {data.unsent > 1 ? "les" : "la"} renvoyer.</p>}
    <Button variant="outline" onClick={onChoose}>Choisir un autre mode</Button>
  </>;
}

