import { Suspense, useDeferredValue, useState } from "react";
import { GermanWord } from "@/components/GermanWord";
import { Link } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Copy, Eye, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { schoolLibraryQuery, schoolWordsQuery } from "@/lib/school-library";
import { SCHOOL_GRADES } from "@/lib/school-grade";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";

export function SchoolLibrary() {
  const [grade, setGrade] = useState("all");
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const filters = useDeferredValue({ grade, page, search });
  const pending = grade !== filters.grade || page !== filters.page || search !== filters.search;
  function clearSearch() { setSearch(""); setPage(0); }
  return <div className="space-y-6">
    <Link to="/enseignant" className="text-sm underline">← Mes classes et listes</Link>
    <h1 className="text-3xl font-bold">Bibliothèque de l’école</h1>
    <div className="relative max-w-xl">
      <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input type="text" role="searchbox" inputMode="search" aria-label="Rechercher par titre ou thème" placeholder="Rechercher par titre ou thème…" value={search}
        onChange={event => { setSearch(event.target.value); setPage(0); }} className="pr-12 pl-10" />
      {search && <Button size="icon" variant="ghost" aria-label="Effacer la recherche" title="Effacer la recherche"
        onClick={clearSearch} className="absolute top-1/2 right-1 size-8 -translate-y-1/2"><X className="size-4" /></Button>}
    </div>
    <div role="group" aria-label="Filtrer par degré scolaire" className="flex flex-wrap gap-2">
      {[{ value: "all", label: "Toutes" }, ...SCHOOL_GRADES.map(value => ({ value, label: value })), { value: "unclassified", label: "Non classées" }].map(filter =>
        <Button key={filter.value} variant={grade === filter.value ? "default" : "outline"} aria-pressed={grade === filter.value}
          onClick={() => { setGrade(filter.value); setPage(0); }}>{filter.label}</Button>)}
    </div>
    <div aria-busy={pending} className={pending ? "opacity-60" : ""}>
      <Suspense fallback={<p role="status">Chargement des listes…</p>}>
        <SharedLists grade={filters.grade} page={filters.page} search={filters.search} setPage={setPage} clearSearch={clearSearch} />
      </Suspense>
    </div>
  </div>;
}

function SharedLists({ grade, page, search, setPage, clearSearch }: { grade: string; page: number; search: string; setPage: (page: number) => void; clearSearch: () => void }) {
  const { data } = useSuspenseQuery(schoolLibraryQuery(grade, page, search));
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ id: string; title: string; count: number } | null>(null);
  const [copied, setCopied] = useState<Record<string, string>>({});
  async function copy(id: string) {
    if (busy) return;
    setBusy(id);
    try {
      const { data: newId, error } = await supabase.rpc("copy_school_list", { _list: id });
      if (error) throw error;
      if (!newId) throw new Error("La copie n’a pas pu être créée.");
      setCopied(previous => ({ ...previous, [id]: newId }));
      await qc.invalidateQueries({ queryKey: ["lists"] });
      toast.success("Copie indépendante ajoutée à Mes listes.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "La copie n’a pas pu être créée."); }
    finally { setBusy(null); }
  }
  return <>
    {data.length === 0 && <div role="status" className="space-y-3 py-6">
      <p className="text-muted-foreground">{search.trim() ? "Aucune liste ne correspond à votre recherche pour ce degré." : "Aucune liste partagée pour ce degré."}</p>
      {search.trim() && <Button variant="outline" onClick={clearSearch}><X className="size-4" />Effacer la recherche</Button>}
    </div>}
    <ul className="grid gap-4 md:grid-cols-2">
      {data.map(list => <li key={list.id} className="min-w-0 rounded-lg border bg-card p-4">
        <div className="flex items-start justify-between gap-3">
          <h2 className="min-w-0 break-words text-lg font-bold">{list.title}</h2>
          <span className="shrink-0 text-sm font-medium text-muted-foreground">{list.school_grade ?? "Non classée"}</span>
        </div>
        <p className="mt-1 break-words text-sm text-muted-foreground">{list.author}{list.is_mine ? " · Votre liste" : ""} · {list.word_count} mots · {list.level}</p>
        {list.description && <p className="mt-2 break-words text-sm">{list.description}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setPreview({ id: list.id, title: list.title, count: list.word_count })}><Eye className="size-4" />Aperçu</Button>
          {copied[list.id] ? <Button size="sm" asChild><Link to="/enseignant/listes/$listId" params={{ listId: copied[list.id] ?? "" }}>Ouvrir ma copie</Link></Button>
            : <Button size="sm" disabled={busy !== null} onClick={() => copy(list.id)}><Copy className="size-4" />{busy === list.id ? "Copie…" : "Copier dans Mes listes"}</Button>}
        </div>
      </li>)}
    </ul>
    <div className="flex items-center justify-between gap-2">
      <Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft className="size-4" />Précédent</Button>
      <span className="text-sm">Page {page + 1}</span>
      <Button variant="outline" disabled={data.length < 24} onClick={() => setPage(page + 1)}>Suivant<ChevronRight className="size-4" /></Button>
    </div>
    <Dialog open={preview !== null} onOpenChange={open => { if (!open) setPreview(null); }}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogTitle className="pr-6 break-words">{preview?.title}</DialogTitle>
        <DialogDescription>{preview?.count ?? 0} mots · Aperçu de la liste partagée</DialogDescription>
        {preview && <Suspense fallback={<p role="status">Chargement des mots…</p>}><SharedWords key={preview.id} id={preview.id} count={preview.count} /></Suspense>}
      </DialogContent>
    </Dialog>
  </>;
}

function SharedWords({ id, count }: { id: string; count: number }) {
  const [page, setPage] = useState(0);
  const { data } = useSuspenseQuery(schoolWordsQuery(id, page));
  return <>
    <ul className="divide-y">{data.map((word, index) => <li key={index} className="py-2">
      <div className="grid grid-cols-2 gap-3 text-sm"><b className="break-words"><GermanWord text={word.german} /></b><span className="break-words">{word.french}</span></div>
      {word.example_de && <p className="mt-1 break-words text-sm text-muted-foreground">{word.example_de} — {word.example_fr}</p>}
    </li>)}</ul>
    {count > 50 && <div className="flex items-center justify-between gap-2">
      <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Précédent</Button>
      <span className="text-sm">{page * 50 + 1}–{page * 50 + data.length} / {count}</span>
      <Button size="sm" variant="outline" disabled={(page + 1) * 50 >= count} onClick={() => setPage(page + 1)}>Suivant</Button>
    </div>}
  </>;
}