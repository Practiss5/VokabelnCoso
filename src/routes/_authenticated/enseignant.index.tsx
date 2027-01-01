import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { meQuery } from "@/lib/session";
import { AppShell } from "@/components/AppShell";
import { TeacherOnly } from "@/components/TeacherOnly";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TeacherManagement } from "@/components/TeacherManagement";
import { ShareSchoolList } from "@/components/ShareSchoolList";
import { Copy, FolderPlus, Plus, Search, X } from "lucide-react";
import { matchesListSearch } from "@/lib/list-search";
import { WordImportFields } from "@/components/WordImportFields";
import { importSummary, type ImportRow } from "@/lib/import";

export const Route = createFileRoute("/_authenticated/enseignant/")({
  head: () => ({ meta: [{ title: "Espace enseignant — Vocabulaire Allemand" }, { name: "description", content: "Classes et listes de vocabulaire." }, { property: "og:title", content: "Espace enseignant — Vocabulaire Allemand" }, { property: "og:description", content: "Classes et listes de vocabulaire." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => (
    <AppShell>
      <TeacherHome />
    </AppShell>
  ),
});

function TeacherHome() {
  return (
    <TeacherOnly>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl font-bold">Espace enseignant</h1>
        <TeacherManagement />
      </div>
      <div className="mt-8 grid gap-8 md:grid-cols-2">
        <Classes />
        <Lists />
      </div>
    </TeacherOnly>
  );
}

function Classes() {
  const { data: me } = useSuspenseQuery(meQuery);
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const { data } = useQuery({
    queryKey: ["classes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("classes").select("id, name, profiles(count)").eq("teacher_id", me!.id).order("created_at");
      if (error) throw error;
      return data;
    },
  });
  async function create(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from("classes").insert({ name: name.trim(), teacher_id: me!.id });
    if (error) { toast.error(error.message); return; }
    setName("");
    qc.invalidateQueries({ queryKey: ["classes"] });
  }
  return (
    <section className="word-card p-5">
      <h2 className="text-2xl font-bold">Mes classes</h2>
      <form onSubmit={create} className="mt-4 flex gap-2">
        <Input required placeholder="Nom de la classe (ex. 3e B)" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit">Créer</Button>
      </form>
      <ul className="mt-4 divide-y">
        {data?.map((c) => (
          <li key={c.id}>
            <Link to="/enseignant/classes/$classId" params={{ classId: c.id }} className="flex items-center justify-between py-3 hover:bg-muted/50">
              <span className="font-medium">{c.name}</span>
              <span className="text-sm text-muted-foreground">
                {(c.profiles as unknown as { count: number }[])[0]?.count ?? 0} élèves
              </span>
            </Link>
          </li>
        ))}
        {data?.length === 0 && <li className="py-3 text-sm text-muted-foreground">Aucune classe pour l'instant.</li>}
      </ul>
    </section>
  );
}

type L = { id: string; title: string; description: string; folder_id: string | null; words: unknown; is_shared: boolean; school_grade: string | null };
function Lists() {
  const { data: me } = useSuspenseQuery(meQuery);
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [importText, setImportText] = useState("");
  const [importRows, setImportRows] = useState<ImportRow[] | null>(null);
  const [createdListId, setCreatedListId] = useState<string | null>(null);
  const [folderName, setFolderName] = useState("");
  const [shareCode, setShareCode] = useState("");
  const [search, setSearch] = useState("");
  const [action, setAction] = useState<"list" | "folder" | "copy" | null>(null);
  const actionButton = useRef<HTMLButtonElement | null>(null);
  const { data } = useQuery({
    queryKey: ["lists"],
    queryFn: async () => {
      const [lists, folders, classes, settings] = await Promise.all([
        supabase.from("vocab_lists").select("id, title, description, folder_id, words(count)").eq("teacher_id", me?.id ?? "").order("created_at"),
        supabase.from("list_folders").select("id, name, share_code").eq("teacher_id", me!.id).order("name"),
        supabase.from("classes").select("id, name").eq("teacher_id", me!.id).order("name"),
        supabase.rpc("my_list_settings"),
      ]);
      if (lists.error) throw lists.error;
      if (settings.error) throw settings.error;
      const byId = new Map(settings.data.map((s) => [s.id, s]));
      return { lists: lists.data.map((l) => {
        const setting = byId.get(l.id);
        if (!setting) throw new Error("Les réglages de la liste n’ont pas pu être chargés.");
        return { ...l, school_grade: setting.school_grade, is_shared: setting.is_shared };
      }) as L[], folders: folders.data ?? [], classes: classes.data ?? [] };
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["lists"] });
  const { validRows, incomplete } = importSummary(importRows);
  const importNeedsReview = !!importText.trim() && (importRows === null || validRows.length === 0 || incomplete);
  const createList = useMutation({
    mutationFn: async () => {
      if (importNeedsReview) throw new Error("Vérifiez l’aperçu et complétez ou retirez les lignes incomplètes avant de créer la liste.");
      let id = createdListId;
      if (!id) {
        const result = await supabase.from("vocab_lists").insert({ title: title.trim(), teacher_id: me!.id }).select("id").single();
        if (result.error) throw new Error(result.error.message);
        id = result.data.id;
        setCreatedListId(id);
      }
      if (validRows.length) {
        const { error } = await supabase.from("words").insert(validRows.map((r) => ({ list_id: id!, german: r.german.trim(), french: r.french.trim() })));
        if (error) throw new Error("La liste est créée, mais les mots n’ont pas été ajoutés. Votre aperçu est conservé : réessayez.");
      }
    },
    onSuccess: () => {
      toast.success(validRows.length ? `Liste créée avec ${validRows.length} mots` : "Liste créée");
      setTitle(""); setImportText(""); setImportRows(null); setCreatedListId(null); setAction(null); refresh();
    },
    onError: (error) => { toast.error(error.message); refresh(); },
  });
  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!createList.isPending) createList.mutate();
  }
  async function createFolder(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from("list_folders").insert({ name: folderName.trim(), teacher_id: me!.id });
    if (error) { toast.error(error.message); return; }
    setFolderName(""); setAction(null); refresh();
  }
  async function importFolder(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.rpc("copy_folder", { _code: shareCode });
    if (error) { toast.error(error.message); return; }
    toast.success("Classeur copié dans vos listes"); setShareCode(""); setAction(null); refresh();
  }
  async function move(listId: string, folderId: string) {
    const { error } = await supabase.from("vocab_lists").update({ folder_id: folderId || null }).eq("id", listId);
    if (error) toast.error(error.message); else refresh();
  }
  async function removeFolder(id: string) {
    if (!confirm("Supprimer ce classeur ? Les listes ne sont pas supprimées, elles vont dans « Autres listes ».")) return;
    await supabase.from("list_folders").delete().eq("id", id); refresh();
  }
  async function assignFolder(folderId: string, classId: string) {
    const ids = data!.lists.filter((l) => l.folder_id === folderId).map((l) => l.id);
    if (!classId || !ids.length) return;
    const { error } = await supabase.from("list_assignments").upsert(ids.map((list_id) => ({ list_id, class_id: classId })), { onConflict: "list_id,class_id", ignoreDuplicates: true });
    if (error) toast.error(error.message); else toast.success(`${ids.length} listes attribuées à la classe`);
  }
  const row = (l: L) => (
    <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
      <Link to="/enseignant/listes/$listId" params={{ listId: l.id }} className="min-w-0 flex-1 py-1 hover:underline">
        <span className="font-medium">{l.title}</span>{" "}
        <span className="text-sm text-muted-foreground">· {(l.words as { count: number }[])[0]?.count ?? 0} mots</span>
        {l.school_grade && <span className="ml-2 text-sm text-muted-foreground">{l.school_grade}</span>}
      </Link>
      <select aria-label={`Classeur de ${l.title}`} value={l.folder_id ?? ""} onChange={(e) => move(l.id, e.target.value)} className="h-9 max-w-36 rounded-md border border-input bg-background px-2 text-sm">
        <option value="">Sans classeur</option>
        {data!.folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
      <ShareSchoolList id={l.id} title={l.title} shared={l.is_shared} />
    </li>
  );
  const filteredLists = data?.lists.filter((l) => matchesListSearch(l, search)) ?? [];
  const loose = filteredLists.filter((l) => !l.folder_id || !data?.folders.some((f) => f.id === l.folder_id));
  return (
    <section className="word-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold">Mes listes</h2>
        <Button asChild variant="outline"><Link to="/enseignant/bibliotheque">Bibliothèque de l’école</Link></Button>
      </div>
      <div className="relative mt-4">
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="text" inputMode="search" role="searchbox" aria-label="Rechercher dans Mes listes par titre ou thème" placeholder="Rechercher par titre ou thème…" value={search} onChange={(e) => setSearch(e.target.value)} className="pr-12 pl-10" />
        {search && <Button size="icon" variant="ghost" aria-label="Effacer la recherche dans Mes listes" title="Effacer la recherche" onClick={() => setSearch("")} className="absolute top-1/2 right-1 size-8 -translate-y-1/2"><X className="size-4" /></Button>}
      </div>
      {search.trim() && data && <p role="status" className="mt-2 text-sm text-muted-foreground">{filteredLists.length} liste{filteredLists.length > 1 ? "s" : ""} trouvée{filteredLists.length > 1 ? "s" : ""}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={(e) => { actionButton.current = e.currentTarget; setAction("list"); }}><Plus aria-hidden="true" className="size-4" />Nouvelle liste</Button>
        <Button size="sm" variant="outline" onClick={(e) => { actionButton.current = e.currentTarget; setAction("folder"); }}><FolderPlus aria-hidden="true" className="size-4" />Nouveau classeur</Button>
        <Button size="sm" variant="outline" onClick={(e) => { actionButton.current = e.currentTarget; setAction("copy"); }}><Copy aria-hidden="true" className="size-4" />Copier un classeur</Button>
      </div>
      <Dialog open={action !== null} onOpenChange={(open) => !open && !createList.isPending && setAction(null)}>
        <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg" onCloseAutoFocus={(e) => { e.preventDefault(); actionButton.current?.focus(); }}>
          <DialogHeader>
            <DialogTitle>{action === "list" ? "Nouvelle liste" : action === "folder" ? "Nouveau classeur" : "Copier un classeur"}</DialogTitle>
            <DialogDescription>{action === "list" ? "Donnez un titre à votre liste et collez vos mots pour les importer en une fois, ou créez une liste vide." : action === "folder" ? "Créez un classeur pour regrouper vos listes." : "Saisissez le code partagé par votre collègue pour obtenir votre propre copie du classeur et de ses listes."}</DialogDescription>
          </DialogHeader>
          <form onSubmit={action === "list" ? create : action === "folder" ? createFolder : importFolder} className="space-y-5">
            <div className="space-y-2">
              {action === "list" ? <>
                <Label htmlFor="new-list-title">Titre de la liste</Label>
                <Input id="new-list-title" required disabled={createList.isPending || !!createdListId} placeholder="Ex. La maison" value={title} onChange={(e) => setTitle(e.target.value)} />
              </> : action === "folder" ? <>
                <Label htmlFor="new-folder-name">Nom du classeur</Label>
                <Input id="new-folder-name" required placeholder="Ex. Kapitel 1" value={folderName} onChange={(e) => setFolderName(e.target.value)} />
              </> : <>
                <Label htmlFor="copy-folder-code">Code du classeur</Label>
                <Input id="copy-folder-code" required placeholder="Ex. A1B2C3D4" value={shareCode} onChange={(e) => setShareCode(e.target.value)} className="font-mono uppercase" />
              </>}
            </div>
            {action === "list" && <>
              {createdListId && <p role="status" className="text-sm text-muted-foreground">La liste est déjà créée. Réessayez pour y ajouter les mots sans créer une seconde liste.</p>}
              <WordImportFields text={importText} rows={importRows} onText={setImportText} onRows={setImportRows} disabled={createList.isPending} />
              {importNeedsReview && <p className="text-sm text-muted-foreground">Cliquez sur « Aperçu des mots », puis vérifiez les deux colonnes. Les lignes incomplètes doivent être complétées ou retirées.</p>}
            </>}
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" disabled={createList.isPending} onClick={() => setAction(null)}>Annuler</Button>
              <Button type="submit" disabled={action === "list" && (createList.isPending || importNeedsReview)}>{action === "copy" ? "Copier" : action === "list" && createList.isPending ? "Enregistrement…" : action === "list" && createdListId ? "Réessayer l’import" : "Créer"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <div className="mt-4 space-y-3">
        {data?.folders.map((f) => {
          const inside = filteredLists.filter((l) => l.folder_id === f.id);
          if (search.trim() && inside.length === 0) return null;
          return (
            <details key={f.id} className="rounded-lg border p-3">
              <summary className="cursor-pointer text-lg font-bold">📁 {f.name} <span className="text-sm font-normal text-muted-foreground">({inside.length} listes)</span></summary>
              <ul className="mt-2 divide-y">{inside.map(row)}</ul>
              {inside.length === 0 && <p className="text-sm text-muted-foreground">Classeur vide : rangez-y une liste avec le menu à droite.</p>}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {inside.length > 0 && data.classes.length > 0 && (
                  <select aria-label={`Attribuer le classeur ${f.name}`} value="" onChange={(e) => assignFolder(f.id, e.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
                    <option value="">Attribuer tout le classeur à…</option>
                    {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                )}
                <span className="text-sm text-muted-foreground">Code de partage : <b className="font-mono text-foreground">{f.share_code}</b></span>
                <Button size="sm" variant="ghost" onClick={() => removeFolder(f.id)}>Supprimer le classeur</Button>
              </div>
            </details>
          );
        })}
        {data && (data.folders.length > 0 ? loose.length > 0 : true) && (
          <div>
            {data.folders.length > 0 && <h3 className="font-bold">Autres listes</h3>}
            <ul className="divide-y">{loose.map(row)}</ul>
          </div>
        )}
        {data?.lists.length === 0 && <p className="text-sm text-muted-foreground">Aucune liste pour l'instant.</p>}
        {data && data.lists.length > 0 && search.trim() && filteredLists.length === 0 && <div className="space-y-2">
          <p className="text-sm text-muted-foreground">Aucune liste ne correspond à votre recherche.</p>
          <Button variant="outline" onClick={() => setSearch("")}><X className="size-4" />Effacer la recherche</Button>
        </div>}
      </div>
    </section>
  );
}
