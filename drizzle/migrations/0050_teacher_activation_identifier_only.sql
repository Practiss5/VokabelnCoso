CREATE OR REPLACE FUNCTION public.activate_teacher(_identifier text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE target_id uuid; target_email text; identifier text;
BEGIN
 IF NOT public.can_manage_teachers() THEN RAISE EXCEPTION 'Gestion réservée au responsable.' USING ERRCODE = '42501'; END IF;
 identifier := lower(trim(_identifier));
 IF identifier IS NULL OR length(identifier) < 3 OR length(identifier) > 254 THEN RAISE EXCEPTION 'Identifiant invalide.'; END IF;
 IF position('@' in identifier) > 0 THEN
   -- E-mail addresses are auto-confirmed at sign-up, so they never prove who owns the account.
   IF identifier !~ '^t-[a-z0-9._-]{3,80}@prof\.vokabeln\.local$' THEN
     RAISE EXCEPTION 'Une adresse e-mail ne peut pas être activée : utilise l’identifiant enseignant du collègue.';
   END IF;
   target_email := identifier;
 ELSE
   IF identifier !~ '^[a-z0-9._-]{3,80}$' THEN RAISE EXCEPTION 'Identifiant invalide.'; END IF;
   target_email := 't-' || identifier || '@prof.vokabeln.local';
 END IF;
 SELECT id INTO target_id FROM auth.users
  WHERE lower(email) = target_email AND deleted_at IS NULL
  FOR UPDATE;
 IF target_id IS NULL THEN RAISE EXCEPTION 'Compte introuvable : utilise l’identifiant enseignant du collègue.'; END IF;
 IF EXISTS (SELECT 1 FROM public.profiles WHERE id = target_id AND class_id IS NOT NULL) OR EXISTS (SELECT 1 FROM public.student_codes WHERE student_id = target_id) THEN
   RAISE EXCEPTION 'Un compte élève ne peut pas devenir enseignant.';
 END IF;
 IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = target_id AND role = 'teacher') THEN RETURN 'already_active'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.teacher_requests WHERE user_id = target_id AND status = 'pending') THEN
   RAISE EXCEPTION 'Aucune demande en attente pour cet identifiant : utilise la liste « Demandes en attente ».';
 END IF;
 INSERT INTO public.user_roles(user_id, role) VALUES (target_id, 'teacher') ON CONFLICT (user_id, role) DO NOTHING;
 DELETE FROM public.user_roles WHERE user_id = target_id AND role = 'student';
 UPDATE public.teacher_requests SET status = 'approved', decided_at = now() WHERE user_id = target_id AND status = 'pending';
 RETURN 'activated';
END;
$function$;