CREATE TABLE public.teacher_requests (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','refused')),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);
GRANT ALL ON public.teacher_requests TO service_role;
ALTER TABLE public.teacher_requests ENABLE ROW LEVEL SECURITY;

INSERT INTO public.teacher_requests (user_id, created_at)
SELECT u.id, u.created_at FROM auth.users u JOIN public.profiles p ON p.id = u.id
WHERE u.deleted_at IS NULL AND lower(u.email) LIKE 't-%@prof.vokabeln.local'
  AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role = 'teacher')
  AND p.class_id IS NULL AND NOT EXISTS (SELECT 1 FROM public.student_codes sc WHERE sc.student_id = u.id)
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare _class uuid; _code_id uuid;
begin
  if coalesce(new.raw_user_meta_data->>'student_code', '') <> '' then
    select sc.id, sc.class_id into _code_id, _class from public.student_codes sc
     where sc.code = upper(trim(new.raw_user_meta_data->>'student_code')) and not sc.revoked and sc.student_id is null;
  else
    select id into _class from public.classes
     where join_code = upper(trim(coalesce(new.raw_user_meta_data->>'class_code', '')));
  end if;
  insert into public.profiles (id, full_name, class_id)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''), _class);
  insert into public.user_roles (user_id, role) values (new.id, 'student');
  if _code_id is not null then
    update public.student_codes set student_id = new.id where id = _code_id;
  end if;
  if _code_id is null and _class is null and lower(coalesce(new.email, '')) like 't-%@prof.vokabeln.local' then
    insert into public.teacher_requests (user_id) values (new.id) on conflict do nothing;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.list_teacher_requests()
 RETURNS TABLE(user_id uuid, full_name text, identifier text, created_at timestamptz)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.can_manage_teachers() THEN RAISE EXCEPTION 'Gestion réservée au responsable.' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  SELECT t.user_id, p.full_name,
         regexp_replace(lower(u.email), '^t-(.*)@prof\.vokabeln\.local$', '\1'),
         t.created_at
  FROM public.teacher_requests t
  JOIN public.profiles p ON p.id = t.user_id
  JOIN auth.users u ON u.id = t.user_id
  WHERE t.status = 'pending' AND u.deleted_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = t.user_id AND r.role = 'teacher')
  ORDER BY t.created_at DESC;
END $function$;

CREATE OR REPLACE FUNCTION public.decide_teacher_request(_user uuid, _approve boolean)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.can_manage_teachers() THEN RAISE EXCEPTION 'Gestion réservée au responsable.' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM public.teacher_requests WHERE user_id = _user AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Demande introuvable ou déjà traitée.'; END IF;
  IF _approve THEN
    IF EXISTS (SELECT 1 FROM public.profiles WHERE id = _user AND class_id IS NOT NULL)
       OR EXISTS (SELECT 1 FROM public.student_codes WHERE student_id = _user) THEN
      RAISE EXCEPTION 'Un compte élève ne peut pas devenir enseignant.';
    END IF;
    INSERT INTO public.user_roles(user_id, role) VALUES (_user, 'teacher') ON CONFLICT (user_id, role) DO NOTHING;
    DELETE FROM public.user_roles WHERE user_id = _user AND role = 'student';
  END IF;
  UPDATE public.teacher_requests SET status = CASE WHEN _approve THEN 'approved' ELSE 'refused' END, decided_at = now() WHERE user_id = _user;
  RETURN CASE WHEN _approve THEN 'approved' ELSE 'refused' END;
END $function$;

REVOKE EXECUTE ON FUNCTION public.list_teacher_requests() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.decide_teacher_request(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.list_teacher_requests() TO authenticated;
GRANT EXECUTE ON FUNCTION public.decide_teacher_request(uuid, boolean) TO authenticated;