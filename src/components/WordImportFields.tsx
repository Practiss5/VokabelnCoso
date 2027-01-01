import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { importSummary, parseImport, type ImportRow } from "@/lib/import";

export function WordImportFields({ text, rows, onText, onRows, disabled }: {
  text: string;
  rows: ImportRow[] | null;
  onText: (text: string) => void;
  onRows: (rows: ImportRow[] | null) => void;
  disabled: boolean;
}) {
  const { duplicates, validRows } = importSummary(rows);
  const valid = validRows.length;
  return <fieldset disabled={disabled} className="min-w-0 space-y-3">
    <div className="space-y-2">
      <Label htmlFor="new-list-words">Coller les mots (facultatif)</Label>
      <p id="new-list-import-help" className="text-sm text-muted-foreground">Copiez deux colonnes depuis Excel ou Word, ou un mot par ligne séparé par = ou ;. Vérifiez l’ordre des langues dans l’aperçu : aucun article n’est ajouté automatiquement.</p>
      <Textarea id="new-list-words" aria-describedby="new-list-import-help" rows={4} value={text} onChange={(e) => { onText(e.target.value); onRows(null); }} placeholder={"der Hund\tle chien\ndas Haus, ¨-er\tla maison"} />
      <Button type="button" variant="secondary" disabled={!text.trim()} onClick={() => onRows(parseImport(text))}>Aperçu des mots</Button>
    </div>
    {rows !== null && <div className="space-y-3">
      <p role="status" className="text-sm font-medium">{valid} mot(s) prêt(s) à importer · {duplicates.size} doublon(s) ignoré(s)</p>
      <Button type="button" size="sm" variant="outline" onClick={() => onRows(rows.map((row) => ({ ...row, german: row.french, french: row.german })))}>⇄ Inverser les colonnes</Button>
      <div className="max-h-64 space-y-3 overflow-y-auto rounded-md border p-2">
        {rows.map((row, i) => {
          const update = (patch: Partial<ImportRow>) => onRows(rows.map((item, j) => i === j ? { ...item, ...patch } : item));
          return <div key={i} className="space-y-1 border-b pb-3 last:border-b-0">
            <div className="grid grid-cols-2 gap-2">
              <div className="min-w-0 space-y-1"><Label htmlFor={`import-german-${i}`}>Allemand · ligne {i + 1}</Label><Input id={`import-german-${i}`} value={row.german} onChange={(e) => update({ german: e.target.value })} /></div>
              <div className="min-w-0 space-y-1"><Label htmlFor={`import-french-${i}`}>Français · ligne {i + 1}</Label><Input id={`import-french-${i}`} value={row.french} onChange={(e) => update({ french: e.target.value })} /></div>
            </div>
            {duplicates.has(i) && <p className="text-xs text-muted-foreground">Doublon : cette ligne ne sera pas ajoutée.</p>}
            {(!row.german.trim() || !row.french.trim()) && <p className="text-xs text-destructive">Ligne incomplète : complétez les deux champs ou retirez-la.</p>}
            <Button type="button" size="sm" variant="ghost" aria-label={`Retirer la ligne ${i + 1}`} onClick={() => onRows(rows.filter((_, j) => i !== j))}>Retirer</Button>
          </div>;
        })}
      </div>
    </div>}
  </fieldset>;
}