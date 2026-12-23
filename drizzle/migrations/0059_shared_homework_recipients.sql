CREATE OR REPLACE FUNCTION public.homework_targets_student(_student uuid, _student_ids uuid[])
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO 'public'
AS $function$
 SELECT _student IS NOT NULL AND (_student_ids IS NULL OR coalesce(_student = ANY(_student_ids), false))
$function$;
REVOKE ALL ON FUNCTION public.homework_targets_student(uuid,uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.homework_targets_student(uuid,uuid[]) TO authenticated, service_role;
COMMENT ON FUNCTION public.homework_targets_student(uuid,uuid[]) IS 'Shared recipient predicate: NULL = whole class, empty array = nobody. Callers also enforce class membership. No data read or ownership bypass.';

DO $migration$
DECLARE d text; n text; before_done text; after_done text; before_rewards text; after_rewards text;
BEGIN
 -- Verify the old and shared predicates agree for every existing class/student pair.
 IF EXISTS (SELECT 1 FROM public.homeworks h JOIN public.profiles p ON p.class_id=h.class_id
   WHERE coalesce(h.student_ids IS NULL OR p.id=ANY(h.student_ids),false)
    IS DISTINCT FROM public.homework_targets_student(p.id,h.student_ids)) THEN
  RAISE EXCEPTION 'Existing homework recipient mismatch';
 END IF;
 SELECT md5(coalesce(string_agg(h.id::text||':'||p.id::text||':'||public.student_homework_done(p.id,h.id,NULL)::text,',' ORDER BY h.id,p.id),'')) INTO before_done
 FROM public.homeworks h JOIN public.profiles p ON p.class_id=h.class_id WHERE public.homework_targets_student(p.id,h.student_ids);
 SELECT md5(coalesce(string_agg(p.id::text||':'||public.student_outfit_unlocks(p.id)::text,',' ORDER BY p.id),'')) INTO before_rewards
 FROM public.profiles p WHERE EXISTS (SELECT 1 FROM public.homeworks h WHERE h.class_id=p.class_id);

 -- Start with each effective installed definition, preserving all previous changes.
 d := pg_get_functiondef('public.record_verified_answer(uuid,uuid,text,boolean,text,text,uuid)'::regprocedure);
 n := replace(d,'(h.student_ids is null or _student = any(h.student_ids))','public.homework_targets_student(_student,h.student_ids)');
 IF n=d THEN RAISE EXCEPTION 'record_verified_answer recipient predicate not found'; END IF;
 EXECUTE n;
 d := pg_get_functiondef('public.add_homework_time(uuid,integer)'::regprocedure);
 n := replace(d,'(student_ids IS NULL OR auth.uid() = ANY(student_ids))','public.homework_targets_student(auth.uid(),student_ids)');
 IF n=d THEN RAISE EXCEPTION 'add_homework_time recipient predicate not found'; END IF;
 EXECUTE n;
 d := pg_get_functiondef('public.student_homework_done(uuid,uuid,timestamptz)'::regprocedure);
 n := replace(d,'(h.student_ids IS NULL OR _student = ANY(h.student_ids))','public.homework_targets_student(_student,h.student_ids)');
 IF n=d THEN RAISE EXCEPTION 'student_homework_done recipient predicate not found'; END IF;
 EXECUTE n;
 d := pg_get_functiondef('public.student_outfit_unlocks(uuid)'::regprocedure);
 n := replace(d,'(h.student_ids IS NULL OR _student = ANY(h.student_ids))','public.homework_targets_student(_student,h.student_ids)');
 IF n=d THEN RAISE EXCEPTION 'student_outfit_unlocks recipient predicate not found'; END IF;
 EXECUTE n;
 d := pg_get_functiondef('public.student_homework_group_done(uuid,uuid,timestamptz,timestamptz,uuid[],jsonb,numeric,boolean,timestamptz)'::regprocedure);
 n := replace(d,' IF v_total = 0 THEN RETURN false; END IF;',
 ' IF NOT EXISTS (SELECT 1 FROM public.homeworks h JOIN public.profiles p ON p.class_id=h.class_id WHERE h.id=_homework AND p.id=_student AND public.homework_targets_student(_student,h.student_ids)) THEN RETURN false; END IF;
 IF v_total = 0 THEN RETURN false; END IF;');
 IF n=d THEN RAISE EXCEPTION 'student_homework_group_done entry guard not found'; END IF;
 EXECUTE n;

 SELECT md5(coalesce(string_agg(h.id::text||':'||p.id::text||':'||public.student_homework_done(p.id,h.id,NULL)::text,',' ORDER BY h.id,p.id),'')) INTO after_done
 FROM public.homeworks h JOIN public.profiles p ON p.class_id=h.class_id WHERE public.homework_targets_student(p.id,h.student_ids);
 SELECT md5(coalesce(string_agg(p.id::text||':'||public.student_outfit_unlocks(p.id)::text,',' ORDER BY p.id),'')) INTO after_rewards
 FROM public.profiles p WHERE EXISTS (SELECT 1 FROM public.homeworks h WHERE h.class_id=p.class_id);
 IF before_done IS DISTINCT FROM after_done OR before_rewards IS DISTINCT FROM after_rewards THEN
  RAISE EXCEPTION 'Existing completions or reward eligibility changed';
 END IF;
 IF NOT public.homework_targets_student('00000000-0000-4000-8000-000000000001',NULL)
 OR NOT public.homework_targets_student('00000000-0000-4000-8000-000000000001',ARRAY['00000000-0000-4000-8000-000000000001']::uuid[])
 OR public.homework_targets_student('00000000-0000-4000-8000-000000000002',ARRAY['00000000-0000-4000-8000-000000000001']::uuid[])
 OR public.homework_targets_student('00000000-0000-4000-8000-000000000001',ARRAY[]::uuid[])
 OR public.homework_targets_student(NULL,NULL) THEN RAISE EXCEPTION 'Recipient truth table failed'; END IF;
END $migration$;

ALTER POLICY "student reads class homeworks" ON public.homeworks
 USING (class_id = public.my_class_id() AND public.homework_targets_student((select auth.uid()),student_ids));