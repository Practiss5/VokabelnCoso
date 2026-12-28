import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { GermanWord } from "@/components/GermanWord";
import { CutoutCards } from "@/components/CutoutCards";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { generateExamples } from "@/lib/examples.functions";
import { EXAMPLE_BATCH_SIZE } from "@/lib/example-selection";
import { generateWordAudio } from "@/lib/word-audio.functions";
import { AUDIO_BATCH_SIZE, validAudioPath } from "@/lib/word-audio";
import { supabase } from "@/integrations/supabase/client";
import { meQuery } from "@/lib/session";
import { AppShell } from "@/components/AppShell";
import { TeacherOnly } from "@/components/TeacherOnly";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { GermanAudio } from "@/components/GermanAudio";
import { SCHOOL_GRADES, type SchoolGrade } from "@/lib/school-grade";
import { ShareSchoolList } from "@/components/ShareSchoolList";
import { duplicateIndexes, duplicateWordIds, isDuplicateGerman, normGerman, parseImport, type ImportRow } from "@/lib/import";

export const Route = createFileRoute("/_authenticated/enseignant/listes/$listId")({
  head: () => ({ meta: [{ title: "Liste de vocabulaire — Vocabulaire Allemand" }, { name: "description", content: "Modifier une liste de vocabulaire." }, { property: "og:title", content: "Liste de vocabulaire — Vocabulaire Allemand" }, { property: "og:description", content: "Modifier une liste de vocabulaire." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => (
    <AppShell>
      <TeacherOnly>
        <ListEditor />
      </TeacherOnly>
    </AppShell>
  ),
});

function ListEditor() {
  const { listId } = Route.useParams();
  const { data: me } = useSuspenseQuery(meQuery);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const key = ["list", listId];
  const { data } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const [list, words, classes, assigned, settings] = await Promise.all([
        supabase.from("vocab_lists").select("id, title, level").eq("id", listId).single(),
        supabase.from("words").select("id, german, french, example_de, example_fr, audio_path").eq("list_id", listId).order("created_at"),
        supabase.from("classes").select("id, name").eq("teacher_id", me?.id ?? "").order("name"),
        supabase.from("list_assignments").select("class_id").eq("list_id", listId),
        supabase.rpc("my_list_settings", { _list: listId }),
      ]);
      if (list.error) throw list.error;
      if (settings.error) throw settings.error;
      const setting = settings.data.find((s) => s.id === listId);
      if (!setting) throw new Error("Les réglages de la liste n’ont pas pu être chargés.");
      return { list: { ...list.data, school_grade: setting.school_grade, is_shared: setting.is_shared }, words: words.data ?? [], classes: classes.data ?? [], assigned: new Set((assigned.data ?? []).map((a) => a.class_id)) };
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: key });

  const [de, setDe] = useState("");
  const [fr, setFr] = useState("");
  const [bulk, setBulk] = useState("");

  async function addWord(e: React.FormEvent) {
    e.preventDefault();
    if (data && data.words.some((w) => normGerman(w.german) === normGerman(de))) {
      toast.error(`« ${de.trim()} » est déjà dans cette liste`);
      return;
    }
    const { error } = await supabase.from("words").insert({ list_id: listId, german: de.trim(), french: fr.trim() });
    if (error) { toast.error(error.message); return; }
    setDe(""); setFr(""); refresh();
  }
  const [preview, setPreview] = useState<ImportRow[] | null>(null);
  async function addBulk() {
    const dups = duplicateIndexes(preview ?? [], (data?.words ?? []).map((w) => w.german));
    const rows = (preview ?? []).filter((r, i) => r.german.trim() && r.french.trim() && !dups.has(i))
      .map((r) => ({ list_id: listId, german: r.german.trim(), french: r.french.trim() }));
    if (!rows.length) { toast.error("Aucune ligne valide"); return; }
    const { error } = await supabase.from("words").insert(rows);
    if (error) { toast.error(error.message); return; }
    toast.success(`${rows.length} mots ajoutés`);
    setBulk(""); setPreview(null); refresh();
  }
  async function toggleClass(classId: string, on: boolean) {
    const { error } = on
      ? await supabase.from("list_assignments").insert({ list_id: listId, class_id: classId })
      : await supabase.from("list_assignments").delete().eq("list_id", listId).eq("class_id", classId);
    if (error) { toast.error(error.message); return; }
    refresh();
  }
  async function deleteList() {
    if (!confirm("Supprimer cette liste et tous ses mots ?")) return;
    const { error } = await supabase.from("vocab_lists").delete().eq("id", listId);
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["lists"] });
    navigate({ to: "/enseignant" });
  }
  async function rename(title: string) {
    if (!title.trim() || title === data?.list.title) return;
    const { error } = await supabase.from("vocab_lists").update({ title: title.trim() }).eq("id", listId);
    if (error) toast.error(error.message); else { toast.success("Titre enregistré"); refresh(); }
  }

  const gen = useServerFn(generateExamples);
  const [genBusy, setGenBusy] = useState(false);
  const [selectedWordIds, setSelectedWordIds] = useState<Set<string>>(new Set());
  const selectedWords = (data?.words ?? []).filter((word) => selectedWordIds.has(word.id));
  function toggleWord(id: string, checked: boolean) {
    setSelectedWordIds((current) => {
      const next = new Set(current);
      if (checked) next.add(id); else next.delete(id);
      return next;
    });
  }
  async function generateSelected() {
    if (genBusy || !selectedWords.length) return;
    if (selectedWords.some((word) => word.example_de.trim()) &&
      !confirm("Remplacer les phrases existantes des mots sélectionnés ? Les autres mots resteront inchangés.")) return;
    setGenBusy(true);
    let updated = 0;
    try {
      for (let offset = 0; offset < selectedWords.length; offset += EXAMPLE_BATCH_SIZE) {
        const wordIds = selectedWords.slice(offset, offset + EXAMPLE_BATCH_SIZE).map((word) => word.id);
        const r = await gen({ data: { listId, wordIds } });
        updated += r.updated;
      }
      toast.success(updated ? `${updated} phrases proposées — relisez-les ci-dessous` : "Aucune phrase n'a été proposée. Réessayez.");
    } catch (e) {
      toast.error(`${updated ? `${updated} phrases enregistrées. ` : ""}${e instanceof Error ? e.message : "Erreur"}`);
    } finally { await refresh(); setGenBusy(false); }
  }
  const recordAudio = useServerFn(generateWordAudio);
  const [audioDone, setAudioDone] = useState(0);
  const [audioBusy, setAudioBusy] = useState(false);
  async function recordSelected() {
    if (genBusy || !selectedWords.length) return;
    const todo = selectedWords.filter((word) => !validAudioPath(word.audio_path));
    if (!todo.length) { toast.success("Ces mots ont déjà leur audio enregistré."); return; }
    setGenBusy(true);
    setAudioBusy(true);
    setAudioDone(0);
    let saved = 0;
    try {
      for (let offset = 0; offset < todo.length; offset += AUDIO_BATCH_SIZE) {
        const r = await recordAudio({ data: { listId, wordIds: todo.slice(offset, offset + AUDIO_BATCH_SIZE).map((word) => word.id) } });
        saved += r.saved;
        setAudioDone(saved);
        if (r.error) throw new Error(r.error);
      }
      if (saved === todo.length) toast.success(`Audio enregistré pour ${saved} mot(s)`);
      else toast.error(`Audio enregistré pour ${saved} mot(s) sur ${todo.length}. Relancez pour les mots restants.`);
    } catch (e) {
      toast.error(`${saved ? `${saved} audio(s) enregistré(s). ` : ""}${e instanceof Error ? e.message : "Erreur"}`);
    } finally { await refresh(); setGenBusy(false); setAudioBusy(false); }
  }
  async function setLevel(level: string) {
    const { error } = await supabase.from("vocab_lists").update({ level }).eq("id", listId);
    if (error) toast.error(error.message); else refresh();
  }
  const [gradeBusy, setGradeBusy] = useState(false);
  async function setSchoolGrade(schoolGrade: SchoolGrade | null) {
    if (gradeBusy) return;
    setGradeBusy(true);
    try {
      const { data: saved, error } = await supabase.from("vocab_lists")
        .update({ school_grade: schoolGrade }).eq("id", listId).select("id").single();
      if (error) throw error;
      if (!saved) throw new Error("Le degré n'a pas pu être enregistré.");
      await refresh();
      toast.success("Degré scolaire enregistré");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Le degré n'a pas pu être enregistré.");
    } finally {
      setGradeBusy(false);
    }
  }

  if (!data) return <p>Chargement…</p>;
  const missing = data.words.filter((w) => !w.example_de.trim()).length;
  const withoutAudio = data.words.filter((w) => !validAudioPath(w.audio_path));
  const audioTodo = selectedWords.filter((w) => !validAudioPath(w.audio_path)).length;
  const dupIds = duplicateWordIds(data.words);
  async function cleanDuplicates() {
    const n = dupIds.size;
    if (!n) return;
    if (!confirm(`Supprimer les ${n} mot(s) en double (on garde la première occurrence) ?`)) return;
    const { error } = await supabase.from("words").delete().in("id", [...dupIds]);
    if (error) { toast.error(error.message); return; }
    toast.success(`${n} doublon(s) supprimé(s)`);
    refresh();
  }

  return (
    <div className="space-y-8">
      <Link to="/enseignant" className="text-sm underline">← Retour</Link>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Input defaultValue={data.list.title} onBlur={(e) => rename(e.target.value)} className="h-auto border-0 bg-transparent px-0 font-display text-4xl font-bold shadow-none" />
        <div className="flex flex-wrap gap-2">
          <ShareSchoolList id={listId} title={data.list.title} shared={data.list.is_shared} />
          <Button asChild variant="outline"><Link to="/enseignant/fiche/$listId" params={{ listId: data.list.id }}>🖨️ Fiche de contrôle</Link></Button>
          <Button variant="destructive" onClick={deleteList}>Supprimer la liste</Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">Niveau :</span>
        {["A1", "A2", "B1"].map((l) => (
          <Button key={l} size="sm" variant={data.list.level === l ? "default" : "outline"} onClick={() => setLevel(l)}>{l}</Button>
        ))}
      </div>
      <div role="group" aria-label="Degré scolaire" className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">Degré scolaire :</span>
        {SCHOOL_GRADES.map((grade) => (
          <Button key={grade} size="sm" disabled={gradeBusy} aria-pressed={data.list.school_grade === grade}
            variant={data.list.school_grade === grade ? "default" : "outline"}
            onClick={() => setSchoolGrade(grade)}>{grade}</Button>
        ))}
        <Button size="sm" disabled={gradeBusy} aria-pressed={data.list.school_grade === null}
          variant={data.list.school_grade === null ? "secondary" : "ghost"}
          onClick={() => setSchoolGrade(null)}>Non classée</Button>
      </div>

      <section className="word-card p-5">
        <h2 className="text-xl font-bold">Attribuer aux classes</h2>
        <div className="mt-3 flex flex-wrap gap-4">
          {data.classes.map((c) => (
            <label key={c.id} className="flex items-center gap-2">
              <Checkbox checked={data.assigned.has(c.id)} onCheckedChange={(v) => toggleClass(c.id, v === true)} />
              {c.name}
            </label>
          ))}
          {data.classes.length === 0 && <p className="text-sm text-muted-foreground">Créez d'abord une classe.</p>}
        </div>
      </section>

      <section className="word-card p-5">
        <h2 className="text-xl font-bold">Mots ({data.words.length})</h2>
        <form onSubmit={addWord} className="mt-4 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <Input required placeholder="Allemand (ex. das Haus)" value={de} onChange={(e) => setDe(e.target.value)} />
          <Input required placeholder="Français (ex. la maison)" value={fr} onChange={(e) => setFr(e.target.value)} />
          <Button type="submit">Ajouter</Button>
        </form>
        <div className="mt-4 flex flex-col gap-3 rounded-lg bg-secondary p-3 text-sm">
          <span>Phrases d'exemple : {data.words.length - missing}/{data.words.length}. Écrivez le mot à trouver entre crochets : <code>Ich habe einen [Hund].</code></span>
          <div className="flex flex-wrap items-center gap-2">
            <span role="status" className="font-medium">{selectedWords.length} mot(s) sélectionné(s)</span>
            <Button size="sm" variant="outline" disabled={genBusy || !data.words.length} onClick={() => setSelectedWordIds(new Set(data.words.map((word) => word.id)))}>Tout cocher</Button>
            <Button size="sm" variant="outline" disabled={genBusy || missing === 0} onClick={() => setSelectedWordIds(new Set(data.words.filter((word) => !word.example_de.trim()).map((word) => word.id)))}>Sélectionner sans phrase</Button>
            <Button size="sm" variant="ghost" disabled={genBusy || !selectedWords.length} onClick={() => setSelectedWordIds(new Set())}>Tout décocher</Button>
          </div>
          <Button size="sm" className="h-auto min-h-9 self-start whitespace-normal text-left" disabled={genBusy || !selectedWords.length} onClick={generateSelected}>{genBusy && !audioBusy ? "Génération…" : `✨ Proposer les phrases pour la sélection (${selectedWords.length})`}</Button>
        </div>
        <div className="mt-3 flex flex-col gap-3 rounded-lg bg-secondary p-3 text-sm">
          <span>Prononciation enregistrée : {data.words.length - withoutAudio.length}/{data.words.length} mots. Voix Eldrin en allemand, uniquement les mots. La génération utilise des crédits IA ; les élèves réécoutent ensuite le fichier sans nouvelle génération ni crédits IA supplémentaires.</span>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={genBusy || !withoutAudio.length} onClick={() => setSelectedWordIds(new Set(withoutAudio.map((word) => word.id)))}>Sélectionner sans audio</Button>
            <Button size="sm" className="h-auto min-h-9 whitespace-normal text-left" disabled={genBusy || !audioTodo} onClick={recordSelected}>{audioBusy ? `Enregistrement… ${audioDone}/${audioTodo}` : `🎙️ Générer l’audio pour la sélection (${audioTodo})`}</Button>
          </div>
          <span className="text-xs text-muted-foreground">Powered by ElevenLabs</span>
        </div>
        <CutoutCards title={data.list.title} words={selectedWords} />
        {dupIds.size > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive bg-destructive/10 p-3 text-sm">
            <span>⚠️ {dupIds.size} mot(s) en double dans cette liste (déjà présent une ou plusieurs fois, majuscules et espaces ignorés).</span>
            <Button size="sm" variant="outline" onClick={cleanDuplicates}>Nettoyer les doublons</Button>
          </div>
        )}
        <ul className="mt-4 divide-y">
          {data.words.map((w) => <WordRow key={w.id} word={w} listId={listId} duplicate={dupIds.has(w.id)} allWords={data.words} onChange={refresh} selected={selectedWordIds.has(w.id)} selectionBusy={genBusy} onSelect={(checked) => toggleWord(w.id, checked)} />)}
        </ul>
        <details className="mt-6">
          <summary className="cursor-pointer text-sm font-medium">📥 Import rapide (Quizlet, Excel, Word)</summary>
          <p className="mt-2 text-sm text-muted-foreground">
            Colle un mot par ligne. Séparateurs reconnus : tabulation (export Quizlet / Excel), <code>=</code>, <code>;</code>, <code> - </code> ou virgule.
            L'ordre allemand / français est détecté tout seul. Ex. : <code>der Hund = le chien</code>
          </p>
          <Textarea rows={6} value={bulk} onChange={(e) => { setBulk(e.target.value); setPreview(null); }} className="mt-2" placeholder={"der Hund\tle chien\ndas Haus, ¨-er = la maison"} />
          <Button className="mt-2" variant="secondary" disabled={!bulk.trim()} onClick={() => setPreview(parseImport(bulk))}>Aperçu</Button>
          {preview && (() => {
            const dups = duplicateIndexes(preview, data.words.map((w) => w.german));
            const valid = preview.filter((r, i) => r.german.trim() && r.french.trim() && !dups.has(i)).length;
            return (
            <div className="mt-3 space-y-2">
              <div className="grid grid-cols-[1fr_1fr_auto] gap-2 text-xs font-medium text-muted-foreground"><span>Allemand</span><span>Français</span><span /></div>
              {preview.map((r, i) => {
                const upd = (p: Partial<ImportRow>) => setPreview(preview.map((x, j) => (j === i ? { ...x, ...p } : x)));
                const bad = !r.german.trim() || !r.french.trim();
                const dup = dups.has(i);
                return (
                  <div key={i} className={`grid grid-cols-[1fr_1fr_auto] items-center gap-2 ${bad ? "rounded border border-destructive p-1" : dup ? "rounded border border-dashed p-1 opacity-60" : ""}`}>
                    <Input value={r.german} onChange={(e) => upd({ german: e.target.value })} />
                    <Input value={r.french} onChange={(e) => upd({ french: e.target.value })} />
                    <Button size="sm" variant="ghost" onClick={() => setPreview(preview.filter((_, j) => j !== i))}>✕</Button>
                    {dup && <span className="col-span-3 text-xs text-muted-foreground">⚠️ Déjà présent : ne sera pas ajouté</span>}
                  </div>
                );
              })}
              <div className="flex flex-wrap gap-2">
                <Button onClick={addBulk} disabled={!valid}>Ajouter ces {valid} mots</Button>
                <Button variant="outline" onClick={() => setPreview(preview.map((r) => ({ ...r, german: r.french, french: r.german })))}>⇄ Inverser les colonnes</Button>
              </div>
              {dups.size > 0 && <p className="text-xs text-muted-foreground">{dups.size} mot(s) déjà présent(s) ignoré(s).</p>}
              {preview.some((r) => !r.german.trim() || !r.french.trim()) && <p className="text-xs text-destructive">Les lignes encadrées en rouge sont incomplètes et ne seront pas ajoutées.</p>}
            </div>
            );
          })()}
        </details>
      </section>
    </div>
  );
}

type W = { id: string; german: string; french: string; example_de: string; example_fr: string; audio_path: string | null };
function WordRow({ word, listId, duplicate, allWords, onChange, selected, selectionBusy, onSelect }: { word: W; listId: string; duplicate: boolean; allWords: W[]; onChange: () => void; selected: boolean; selectionBusy: boolean; onSelect: (checked: boolean) => void }) {
  const [editing, setEditing] = useState(false);
  const [de, setDe] = useState(word.german);
  const [fr, setFr] = useState(word.french);
  const [exDe, setExDe] = useState(word.example_de);
  const [exFr, setExFr] = useState(word.example_fr);
  const [busy, setBusy] = useState(false);
  const gen = useServerFn(generateExamples);
  async function propose() {
    setBusy(true);
    try { await gen({ data: { listId, wordId: word.id } }); toast.success("Phrase proposée"); onChange(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    finally { setBusy(false); }
  }
  async function save() {
    if (exDe.trim() && !/\[[^\]]+\]/.test(exDe)) { toast.error("Mettez le mot à trouver entre crochets [ ]"); return; }
    if (isDuplicateGerman(de, word.id, allWords)) { toast.error(`« ${de.trim()} » existe déjà dans cette liste`); return; }
    const { error } = await supabase.from("words").update({ german: de.trim(), french: fr.trim(), example_de: exDe.trim(), example_fr: exFr.trim() }).eq("id", word.id);
    if (error) { toast.error(error.message); return; }
    setEditing(false); onChange();
  }
  async function remove() {
    if (!confirm(`Supprimer « ${word.german} » ?`)) return;
    const { error } = await supabase.from("words").delete().eq("id", word.id);
    if (error) { toast.error(error.message); return; }
    onChange();
  }
  if (editing)
    return (
      <li className="grid gap-2 py-2 sm:grid-cols-2">
        <Input value={de} onChange={(e) => setDe(e.target.value)} />
        <Input value={fr} onChange={(e) => setFr(e.target.value)} />
        <Input value={exDe} onChange={(e) => setExDe(e.target.value)} placeholder="Phrase : Ich habe einen [Hund]." />
        <Input value={exFr} onChange={(e) => setExFr(e.target.value)} placeholder="Traduction : J'ai un chien." />
        <div className="flex gap-2 sm:col-span-2">
          <Button size="sm" onClick={save}>OK</Button>
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Annuler</Button>
        </div>
      </li>
    );
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <Checkbox aria-label={`Sélectionner ${word.german} pour les cartes, une phrase ou un audio IA`} checked={selected} disabled={selectionBusy || busy} onCheckedChange={(value) => onSelect(value === true)} />
      <div className="min-w-0 flex-1 basis-64">
        <div className="flex items-center gap-2">
          <span className="min-w-0 break-words"><b><GermanWord text={word.german} /></b> {duplicate && <span title="Ce mot apparaît plusieurs fois dans la liste">⚠️</span>} <span className="text-muted-foreground">— {word.french}</span></span>
          <GermanAudio text={word.german} audioPath={word.audio_path} />
          {validAudioPath(word.audio_path) && <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs" title="Prononciation enregistrée">🎙️ IA</span>}
        </div>
        {word.example_de && <div className="mt-1 flex items-center gap-2">
          <span className="min-w-0 break-words text-sm italic">{word.example_de} <span className="not-italic text-muted-foreground">{word.example_fr}</span></span>
          <GermanAudio text={word.example_de} label="Écouter la phrase" />
        </div>}
      </div>
      <span className="flex shrink-0 flex-wrap justify-end gap-1">
        <Button size="sm" variant="ghost" disabled={busy || selectionBusy} onClick={propose}>{busy ? "…" : "✨ Phrase"}</Button>
        <Button size="sm" variant="ghost" disabled={busy || selectionBusy} onClick={() => setEditing(true)}>Modifier</Button>
        <Button size="sm" variant="ghost" disabled={busy || selectionBusy} onClick={remove}>Supprimer</Button>
      </span>
    </li>
  );
}
