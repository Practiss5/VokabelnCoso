CREATE FUNCTION public.my_list_settings(_list uuid DEFAULT NULL)
RETURNS TABLE(id uuid, school_grade text, is_shared boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'teacher') THEN
  RAISE EXCEPTION 'Réservé aux enseignants approuvés' USING ERRCODE = '42501';
 END IF;
 RETURN QUERY SELECT l.id, l.school_grade, l.is_shared FROM public.vocab_lists l
 WHERE l.teacher_id = auth.uid() AND (_list IS NULL OR l.id = _list)
 ORDER BY l.created_at, l.id;
END $function$;
REVOKE ALL ON FUNCTION public.my_list_settings(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_list_settings(uuid) TO authenticated, service_role;
REVOKE SELECT ON public.vocab_lists FROM anon, authenticated;
REVOKE SELECT (school_grade, is_shared) ON public.vocab_lists FROM anon, authenticated;
GRANT SELECT (id, teacher_id, title, description, created_at, level, folder_id) ON public.vocab_lists TO authenticated;
DO $check$
DECLARE t record; expected jsonb; actual jsonb; student uuid; expected_count bigint; actual_count bigint; blocked boolean;
BEGIN
 IF has_column_privilege('authenticated','public.vocab_lists','school_grade','SELECT')
 OR has_column_privilege('authenticated','public.vocab_lists','is_shared','SELECT')
 OR has_column_privilege('anon','public.vocab_lists','school_grade','SELECT')
 OR has_column_privilege('anon','public.vocab_lists','is_shared','SELECT') THEN
  RAISE EXCEPTION 'Private list columns are still readable';
 END IF;
 FOR t IN SELECT user_id FROM public.user_roles WHERE role = 'teacher' LOOP
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', l.id,'school_grade',l.school_grade,'is_shared',l.is_shared) ORDER BY l.id),'[]'::jsonb) INTO expected FROM public.vocab_lists l WHERE l.teacher_id=t.user_id;
  PERFORM set_config('request.jwt.claims',json_build_object('sub',t.user_id,'role','authenticated')::text,true);
  SET LOCAL ROLE authenticated;
  SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.id),'[]'::jsonb) INTO actual FROM public.my_list_settings() s;
  IF actual <> expected THEN RAISE EXCEPTION 'Teacher list settings changed'; END IF;
  PERFORM id,title,level FROM public.vocab_lists LIMIT 1;
  RESET ROLE;
 END LOOP;
 SELECT p.id INTO student FROM public.profiles p WHERE p.class_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=p.id AND r.role='teacher') LIMIT 1;
 IF student IS NOT NULL THEN
  PERFORM set_config('request.jwt.claims',json_build_object('sub',student,'role','authenticated')::text,true);
  SELECT count(*) INTO expected_count FROM public.vocab_lists l WHERE public.student_can_access_list(l.id);
  SET LOCAL ROLE authenticated;
  SELECT count(id) INTO actual_count FROM public.vocab_lists;
  IF actual_count <> expected_count THEN RAISE EXCEPTION 'Student list access changed'; END IF;
  PERFORM id,title,description,level FROM public.vocab_lists LIMIT 1;
  blocked := false;
  BEGIN PERFORM school_grade FROM public.vocab_lists LIMIT 1; EXCEPTION WHEN insufficient_privilege THEN blocked := true; END;
  IF NOT blocked THEN RAISE EXCEPTION 'Student can read school grade'; END IF;
  blocked := false;
  BEGIN PERFORM is_shared FROM public.vocab_lists LIMIT 1; EXCEPTION WHEN insufficient_privilege THEN blocked := true; END;
  IF NOT blocked THEN RAISE EXCEPTION 'Student can read sharing setting'; END IF;
  blocked := false;
  BEGIN PERFORM * FROM public.my_list_settings(); EXCEPTION WHEN insufficient_privilege THEN blocked := true; END;
  IF NOT blocked THEN RAISE EXCEPTION 'Student can call teacher settings'; END IF;
  RESET ROLE;
 END IF;
 PERFORM set_config('request.jwt.claims','',true);
END $check$;