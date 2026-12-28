import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { CardWord } from "@/lib/cutout-cards";

export function CutoutCards({ title, words }: { title: string; words: CardWord[] }) {
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<{ blob: Blob; source: string } | null>(null);
  const source = JSON.stringify([title, words]);
  const file = ready?.source === source ? ready.blob : null;
  async function prepare() {
    if (!words.length || busy) return;
    setBusy(true);
    try {
      const { cutoutCardsDocx } = await import("@/lib/cutout-cards-docx");
      setReady({ blob: await cutoutCardsDocx(title, words), source });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Le document n’a pas pu être préparé.");
    } finally { setBusy(false); }
  }
  async function download() {
    if (!file) return;
    const filename = `Cartes-${title.replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 80) || "vocabulaire"}.docx`;
    const sharedFile = new File([file], filename, { type: file.type });
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [sharedFile] })) {
      try { await navigator.share({ files: [sharedFile], title: filename }); return; }
      catch (error) { if (error instanceof DOMException && error.name === "AbortError") return; }
    }
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url; link.download = filename;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
  return <section className="mt-3 space-y-2 rounded-lg border p-3 text-sm" aria-label="Cartes à découper">
    <h3 className="font-bold">✂️ Cartes à découper (Word)</h3>
    <p>Cochez les mots ci-dessous ou utilisez « Tout cocher ». 12 cartes par feuille A4 : 2 colonnes × 6 lignes, français au recto, allemand au verso, traits pointillés.</p>
    <p className="text-muted-foreground">Imprimez à 100 %, en recto-verso sur le bord long. Les colonnes du verso sont inversées pour aligner les traductions. Le document reste modifiable dans Word.</p>
    <Button size="sm" variant="outline" disabled={busy || !words.length} onClick={prepare}>
      {busy ? "Préparation des cartes…" : `Préparer les cartes Word (${words.length})`}
    </Button>
    {file && <div className="flex flex-wrap items-center gap-2">
      <span role="status">Document prêt : {Math.ceil(words.length / 12)} feuille(s) recto-verso.</span>
      <Button size="sm" onClick={download}>Télécharger les cartes Word</Button>
    </div>}
  </section>;
}