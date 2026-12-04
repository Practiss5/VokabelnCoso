REVOKE INSERT, UPDATE ON public.student_codes FROM authenticated, anon;
GRANT UPDATE (label, revoked) ON public.student_codes TO authenticated;

CREATE TABLE public.student_pin_resets (
  code_id uuid PRIMARY KEY REFERENCES public.student_codes(id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  failures int NOT NULL DEFAULT 0
);
GRANT ALL ON public.student_pin_resets TO service_role;
ALTER TABLE public.student_pin_resets ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.quiz_join_pin(_pin text)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE sid uuid;
BEGIN
  IF NOT public.has_role(auth.uid(), 'student') THEN RETURN false; END IF;
  SELECT qs.id INTO sid FROM public.quiz_sessions qs
   WHERE qs.pin = _pin AND qs.class_id = public.my_class_id()
     AND qs.status <> 'ended' AND qs.created_at > now() - interval '3 hours'
   ORDER BY qs.created_at DESC LIMIT 1;
  IF sid IS NULL THEN RETURN false; END IF;
  INSERT INTO public.quiz_joins(session_id, student_id) VALUES (sid, auth.uid()) ON CONFLICT DO NOTHING;
  RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public.purge_class_data(_class uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  if not public.has_role(auth.uid(), 'teacher')
     or not exists (select 1 from public.classes where id = _class and teacher_id = auth.uid()) then
    raise exception 'Réservé à l''enseignant de la classe';
  end if;
  delete from public.reviews where student_id in (select id from public.profiles where class_id = _class);
  delete from public.skill_progress where student_id in (select id from public.profiles where class_id = _class);
  delete from public.word_progress where student_id in (select id from public.profiles where class_id = _class);
  delete from public.match_games where student_id in (select id from public.profiles where class_id = _class);
  delete from public.tetris_games where student_id in (select id from public.profiles where class_id = _class);
  delete from public.homework_time where student_id in (select id from public.profiles where class_id = _class);
  delete from public.study_time where student_id in (select id from public.profiles where class_id = _class);
  delete from public.student_codes where class_id = _class;
  update public.profiles set class_id = null where class_id = _class;
end $function$;

CREATE OR REPLACE FUNCTION public.activate_teacher(_identifier text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE target_id uuid; target_email text; identifier text; is_real_email boolean := false;
BEGIN
 IF NOT public.can_manage_teachers() THEN RAISE EXCEPTION 'Gestion réservée au responsable.' USING ERRCODE = '42501'; END IF;
 identifier := lower(trim(_identifier));
 IF identifier IS NULL OR length(identifier) < 3 OR length(identifier) > 254 THEN RAISE EXCEPTION 'Identifiant invalide.'; END IF;
 IF position('@' in identifier) > 0 THEN
   IF identifier !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN RAISE EXCEPTION 'Identifiant invalide.'; END IF;
   target_email := identifier;
   is_real_email := identifier NOT LIKE '%@prof.vokabeln.local' AND identifier NOT LIKE '%@eleve.vokabeln.local';
 ELSE
   IF identifier !~ '^[a-z0-9._-]{3,80}$' THEN RAISE EXCEPTION 'Identifiant invalide.'; END IF;
   target_email := 't-' || identifier || '@prof.vokabeln.local';
 END IF;
 SELECT id INTO target_id FROM auth.users
  WHERE lower(email) = target_email AND deleted_at IS NULL
    AND (NOT is_real_email OR email_confirmed_at IS NOT NULL)
  FOR UPDATE;
 IF target_id IS NULL THEN RAISE EXCEPTION 'Compte introuvable ou adresse e-mail non confirmée : utilise l’identifiant enseignant du collègue.'; END IF;
 IF target_email LIKE '%@eleve.vokabeln.local' OR EXISTS (SELECT 1 FROM public.profiles WHERE id = target_id AND class_id IS NOT NULL) OR EXISTS (SELECT 1 FROM public.student_codes WHERE student_id = target_id) THEN
   RAISE EXCEPTION 'Un compte élève ne peut pas devenir enseignant.';
 END IF;
 IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = target_id AND role = 'teacher') THEN RETURN 'already_active'; END IF;
 -- Self-chosen usernames (no mailbox proof) are only activated through a reviewed pending request.
 IF NOT is_real_email AND NOT EXISTS (SELECT 1 FROM public.teacher_requests WHERE user_id = target_id AND status = 'pending') THEN
   RAISE EXCEPTION 'Aucune demande en attente pour cet identifiant : utilise la liste « Demandes en attente ».';
 END IF;
 INSERT INTO public.user_roles(user_id, role) VALUES (target_id, 'teacher') ON CONFLICT (user_id, role) DO NOTHING;
 DELETE FROM public.user_roles WHERE user_id = target_id AND role = 'student';
 UPDATE public.teacher_requests SET status = 'approved', decided_at = now() WHERE user_id = target_id AND status = 'pending';
 RETURN 'activated';
END;
$function$;