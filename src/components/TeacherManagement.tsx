import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { meQuery } from "@/lib/session";
import { useServerFn } from "@tanstack/react-start";
import { resetTeacherPassword } from "@/lib/teacher-password.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function TeacherManagement() {
  const { data: me } = useSuspenseQuery(meQuery);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const { data: allowed } = useQuery({
    queryKey: ["manage-teachers", me?.id],
    enabled: Boolean(me),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("can_manage_teachers");
      if (error) throw error;
      return data;
    },
  });

  const resetFn = useServerFn(resetTeacherPassword);
  const [resetId, setResetId] = useState("");
  const [resetMsg, setResetMsg] = useState<string | null>(null);
  async function reset(event: FormEvent) {
    event.preventDefault();
    if (!window.confirm(`Donner un nouveau mot de passe à ${resetId.trim()} ? L'ancien ne fonctionnera plus.`)) return;
    setBusy(true);
    setResetMsg(null);
    try {
      const r = await resetFn({ data: { identifier: resetId.trim() } });
      setResetMsg("password" in r ? `Nouveau mot de passe pour ${resetId.trim()} : ${r.password} — note-le, il ne sera plus affiché.` : r.error);
    } catch {
      setResetMsg("Réinitialisation impossible. Réessayez.");
    } finally {
      setBusy(false);
    }
  }

  async function activate(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setResult(null);
    setFailure(null);
    try {
      const { data, error } = await supabase.rpc("activate_teacher", { _identifier: identifier.trim() });
      if (error) throw error;
      setResult(data === "already_active" ? "Ce compte possède déjà un accès enseignant." : `Accès enseignant activé pour ${identifier.trim()}. Le collègue peut maintenant se déconnecter puis se reconnecter.`);
      toast.success("Accès enseignant confirmé.");
      void qc.invalidateQueries({ queryKey: ["me"] });
    } catch (error) {
      setFailure(error && typeof error === "object" && "message" in error ? String(error.message) : "Activation impossible. Réessayez.");
    } finally {
      setBusy(false);
    }
  }

  if (!allowed) return null;
  return (
    <Dialog open={open} onOpenChange={(value) => { setOpen(value); setResult(null); setFailure(null); }}>
      <DialogTrigger asChild><Button variant="outline"><UserPlus className="size-4" />Gérer les enseignants</Button></DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Ajouter un collègue enseignant</DialogTitle>
          <DialogDescription>Le collègue crée d’abord son compte depuis « Connexion enseignant » → « Créer un compte enseignant », avec son identifiant et son mot de passe. Aucun e-mail n’est obligatoire.</DialogDescription>
        </DialogHeader>
        <form onSubmit={activate} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="colleague-identifier">Identifiant du collègue (ou e-mail de son compte existant)</Label>
            <Input id="colleague-identifier" value={identifier} onChange={(event) => { setIdentifier(event.target.value); setResult(null); setFailure(null); }} required minLength={3} maxLength={254} autoCapitalize="none" autoCorrect="off" disabled={busy} />
          </div>
          {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
          {result && <p role="status" className="text-sm text-foreground">{result}</p>}
          <Button type="submit" disabled={busy || identifier.trim().length < 3}><UserPlus className="size-4" />{busy ? "Activation…" : "Activer l’accès enseignant"}</Button>
        </form>
        <form onSubmit={reset} className="space-y-3 border-t pt-4">
          <Label htmlFor="reset-identifier">Réinitialiser le mot de passe d’un collègue (identifiant)</Label>
          <Input id="reset-identifier" value={resetId} onChange={(event) => { setResetId(event.target.value); setResetMsg(null); }} minLength={3} maxLength={254} autoCapitalize="none" autoCorrect="off" disabled={busy} />
          {resetMsg && <p role="status" className="text-sm font-medium text-foreground select-all">{resetMsg}</p>}
          <Button type="submit" variant="outline" disabled={busy || resetId.trim().length < 3}>🔄 Nouveau mot de passe</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}