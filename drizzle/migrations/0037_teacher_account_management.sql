CREATE TABLE public.teacher_managers (
 user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE
);
GRANT SELECT ON public.teacher_managers TO authenticated;
GRANT ALL ON public.teacher_managers TO service_role;
ALTER TABLE public.teacher_managers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers read own permission" ON public.teacher_managers FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
INSERT INTO public.teacher_managers(user_id) VALUES ('36b975fb-4671-46b0-a725-a87d6c480dfd');

CREATE FUNCTION public.can_manage_teachers() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.teacher_managers WHERE user_id = auth.uid()) AND public.has_role(auth.uid(), 'teacher'); $$;
REVOKE ALL ON FUNCTION public.can_manage_teachers() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_teachers() TO authenticated, service_role;

CREATE FUNCTION public.activate_teacher(_identifier text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE target_id uuid; target_email text; identifier text;
BEGIN
 IF NOT public.can_manage_teachers() THEN RAISE EXCEPTION 'Gestion réservée au responsable.' USING ERRCODE = '42501'; END IF;
 identifier := lower(trim(_identifier));
 IF identifier IS NULL OR length(identifier) < 3 OR length(identifier) > 254 THEN RAISE EXCEPTION 'Identifiant invalide.'; END IF;
 IF position('@' in identifier) > 0 THEN
   IF identifier !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN RAISE EXCEPTION 'Identifiant invalide.'; END IF;
   target_email := identifier;
 ELSE
   IF identifier !~ '^[a-z0-9._-]{3,80}$' THEN RAISE EXCEPTION 'Identifiant invalide.'; END IF;
   target_email := 't-' || identifier || '@prof.vokabeln.local';
 END IF;
 SELECT id INTO target_id FROM auth.users WHERE lower(email) = target_email AND deleted_at IS NULL FOR UPDATE;
 IF target_id IS NULL THEN RAISE EXCEPTION 'Compte introuvable : le collègue doit d’abord créer son compte enseignant.'; END IF;
 IF target_email LIKE '%@eleve.vokabeln.local' OR EXISTS (SELECT 1 FROM public.profiles WHERE id = target_id AND class_id IS NOT NULL) OR EXISTS (SELECT 1 FROM public.student_codes WHERE student_id = target_id) THEN
   RAISE EXCEPTION 'Un compte élève ne peut pas devenir enseignant.';
 END IF;
 IF public.has_role(target_id, 'teacher') THEN RETURN 'already_active'; END IF;
 INSERT INTO public.user_roles(user_id, role) VALUES (target_id, 'teacher') ON CONFLICT (user_id, role) DO NOTHING;
 DELETE FROM public.user_roles WHERE user_id = target_id AND role = 'student';
 RETURN 'activated';
END;
$$;
REVOKE ALL ON FUNCTION public.activate_teacher(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activate_teacher(text) TO authenticated;
