import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { TeacherOnly } from "@/components/TeacherOnly";
import { SchoolLibrary } from "@/components/SchoolLibrary";
import { schoolLibraryQuery } from "@/lib/school-library";

export const Route = createFileRoute("/_authenticated/enseignant/bibliotheque")({
  head: () => ({ meta: [
    { title: "Bibliothèque de l’école — Vocabulaire Allemand" },
    { name: "description", content: "Listes de vocabulaire partagées entre enseignants approuvés, classées en 9H, 10H et 11H." },
    { property: "og:title", content: "Bibliothèque de l’école — Vocabulaire Allemand" },
    { property: "og:description", content: "Consulter et copier les listes de vocabulaire de vos collègues." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(schoolLibraryQuery()),
  component: () => <AppShell><TeacherOnly><SchoolLibrary /></TeacherOnly></AppShell>,
});