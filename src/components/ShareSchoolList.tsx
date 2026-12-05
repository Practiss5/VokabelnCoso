import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Globe, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export function ShareSchoolList({ id, title, shared }: { id: string; title: string; shared: boolean }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  async function toggle() {
    if (busy) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("set_school_list_shared", { _list: id, _shared: !shared });
      if (error) throw error;
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["lists"] }),
        qc.invalidateQueries({ queryKey: ["list", id] }),
        qc.invalidateQueries({ queryKey: ["school-library"] }),
        qc.invalidateQueries({ queryKey: ["school-library-words", id] }),
      ]);
      toast.success(shared ? "Liste retirée de la bibliothèque ; les copies des collègues sont conservées." : "Liste partagée avec les enseignants approuvés.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Le partage n’a pas pu être modifié.");
    } finally { setBusy(false); }
  }
  return <Button size="sm" variant={shared ? "secondary" : "outline"} disabled={busy} onClick={toggle}
    aria-label={`${shared ? "Retirer de la bibliothèque" : "Partager avec l’école"} : ${title}`}>
    {shared ? <EyeOff className="size-4" /> : <Globe className="size-4" />}
    {busy ? "Enregistrement…" : shared ? "Retirer le partage" : "Partager avec l’école"}
  </Button>;
}