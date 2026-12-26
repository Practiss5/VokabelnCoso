-- 1. Ownership helpers also require the current teacher role.
CREATE OR REPLACE FUNCTION public.owns_list(_list uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.has_role(auth.uid(), 'teacher')
    and exists (select 1 from public.vocab_lists where id = _list and teacher_id = auth.uid())
$function$;

CREATE OR REPLACE FUNCTION public.is_teacher_of_student(_student uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.has_role(auth.uid(), 'teacher') and exists (
    select 1 from public.profiles p join public.classes c on c.id = p.class_id
    where p.id = _student and c.teacher_id = auth.uid()
  )
$function$;

-- 2. Owner policies also require the current teacher role.
ALTER POLICY "teacher reads homeworks" ON public.homeworks
  USING (teacher_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'teacher')));
ALTER POLICY "teacher deletes homeworks" ON public.homeworks
  USING (teacher_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'teacher')));

ALTER POLICY "teacher reads own classes" ON public.classes
  USING (teacher_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'teacher')));
ALTER POLICY "teacher updates classes" ON public.classes
  USING (teacher_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'teacher')));

ALTER POLICY "teacher reads folders" ON public.list_folders
  USING (teacher_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'teacher')));
ALTER POLICY "teacher updates folders" ON public.list_folders
  USING (teacher_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'teacher')))
  WITH CHECK (teacher_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'teacher')));
ALTER POLICY "teacher deletes folders" ON public.list_folders
  USING (teacher_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'teacher')));

ALTER POLICY "teacher reads class homework time" ON public.homework_time
  USING ((select public.has_role((select auth.uid()), 'teacher'))
    AND EXISTS (SELECT 1 FROM public.homeworks h WHERE h.id = homework_time.homework_id AND h.teacher_id = (select auth.uid())));

-- 3. A list can only sit in a folder of the same teacher.
ALTER POLICY "teacher reads own lists" ON public.vocab_lists
  USING (teacher_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'teacher')));
ALTER POLICY "teacher creates lists" ON public.vocab_lists
  WITH CHECK (teacher_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'teacher'))
    AND (folder_id IS NULL OR EXISTS (SELECT 1 FROM public.list_folders f WHERE f.id = vocab_lists.folder_id AND f.teacher_id = (select auth.uid()))));
ALTER POLICY "teacher updates lists" ON public.vocab_lists
  USING (teacher_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'teacher')))
  WITH CHECK (teacher_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'teacher'))
    AND (folder_id IS NULL OR EXISTS (SELECT 1 FROM public.list_folders f WHERE f.id = vocab_lists.folder_id AND f.teacher_id = (select auth.uid()))));

-- 4. A class quiz can only use a list of the teacher who runs it.
ALTER POLICY "teacher owns quiz" ON public.quiz_sessions
  USING (teacher_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'teacher')))
  WITH CHECK (teacher_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'teacher'))
    AND public.owns_list(list_id)
    AND EXISTS (SELECT 1 FROM public.classes c WHERE c.id = quiz_sessions.class_id AND c.teacher_id = (select auth.uid())));

-- 5. The typed text of answers is not readable through the Data API; results stay readable.
REVOKE SELECT ON public.reviews FROM anon, authenticated;
GRANT SELECT (id, student_id, word_id, mode, correct, created_at, skill, error_type, homework_id) ON public.reviews TO authenticated;
REVOKE SELECT ON public.quiz_answers FROM anon, authenticated;
GRANT SELECT (session_id, student_id, q_idx, correct, ms, points, created_at) ON public.quiz_answers TO authenticated;

-- 6. The creation time of a homework is always set by the server for signed-in callers.
CREATE OR REPLACE FUNCTION public.freeze_homework_words()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.created_at := now();
  END IF;
  IF NEW.word_ids IS NULL OR cardinality(NEW.word_ids) = 0 THEN
    NEW.word_ids := ARRAY(SELECT id FROM public.words WHERE list_id = NEW.list_id ORDER BY created_at, id);
  END IF;
  IF NEW.student_ids IS NOT NULL THEN
    NEW.student_ids := ARRAY(SELECT DISTINCT x FROM unnest(NEW.student_ids) x WHERE x IS NOT NULL);
    IF cardinality(NEW.student_ids) = 0 THEN
      RAISE EXCEPTION 'Choisis au moins un élève.';
    END IF;
    IF EXISTS (SELECT 1 FROM unnest(NEW.student_ids) x
               WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = x AND p.class_id = NEW.class_id)) THEN
      RAISE EXCEPTION 'Un élève choisi ne fait pas partie de cette classe.';
    END IF;
  END IF;
  RETURN NEW;
END $function$;

-- 7. Self-check: current teachers keep exactly their data; a student sees none of it; answer text is closed.
DO $check$
DECLARE
  t record; v_student uuid; v_n bigint; v_blocked boolean;
  e_classes bigint; e_lists bigint; e_hw bigint; e_words bigint; e_folders bigint; e_reviews bigint; e_time bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.homeworks'::regclass AND NOT tgisinternal
                 AND tgfoid = 'public.freeze_homework_words()'::regprocedure AND (tgtype & 2) = 2 AND (tgtype & 4) = 4) THEN
    RAISE EXCEPTION 'check: homework BEFORE INSERT trigger missing';
  END IF;
  FOR t IN SELECT r.user_id FROM public.user_roles r WHERE r.role = 'teacher' LOOP
    SELECT count(*) INTO e_classes FROM public.classes WHERE teacher_id = t.user_id;
    SELECT count(*) INTO e_lists FROM public.vocab_lists WHERE teacher_id = t.user_id;
    SELECT count(*) INTO e_hw FROM public.homeworks WHERE teacher_id = t.user_id;
    SELECT count(*) INTO e_folders FROM public.list_folders WHERE teacher_id = t.user_id;
    SELECT count(*) INTO e_words FROM public.words w JOIN public.vocab_lists l ON l.id = w.list_id WHERE l.teacher_id = t.user_id;
    SELECT count(*) INTO e_reviews FROM public.reviews r JOIN public.profiles p ON p.id = r.student_id JOIN public.classes c ON c.id = p.class_id WHERE c.teacher_id = t.user_id;
    SELECT count(*) INTO e_time FROM public.homework_time ht JOIN public.homeworks h ON h.id = ht.homework_id WHERE h.teacher_id = t.user_id;

    PERFORM set_config('request.jwt.claims', json_build_object('sub', t.user_id, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_n FROM public.classes WHERE teacher_id = t.user_id;
    IF v_n <> e_classes THEN RAISE EXCEPTION 'check: classes % vs %', v_n, e_classes; END IF;
    SELECT count(*) INTO v_n FROM public.vocab_lists WHERE teacher_id = t.user_id;
    IF v_n <> e_lists THEN RAISE EXCEPTION 'check: lists % vs %', v_n, e_lists; END IF;
    SELECT count(*) INTO v_n FROM public.homeworks WHERE teacher_id = t.user_id;
    IF v_n <> e_hw THEN RAISE EXCEPTION 'check: homeworks % vs %', v_n, e_hw; END IF;
    SELECT count(*) INTO v_n FROM public.list_folders WHERE teacher_id = t.user_id;
    IF v_n <> e_folders THEN RAISE EXCEPTION 'check: folders % vs %', v_n, e_folders; END IF;
    SELECT count(*) INTO v_n FROM public.words w JOIN public.vocab_lists l ON l.id = w.list_id WHERE l.teacher_id = t.user_id;
    IF v_n <> e_words THEN RAISE EXCEPTION 'check: words % vs %', v_n, e_words; END IF;
    SELECT count(r.id) INTO v_n FROM public.reviews r WHERE r.student_id <> t.user_id;
    IF v_n <> e_reviews THEN RAISE EXCEPTION 'check: reviews % vs %', v_n, e_reviews; END IF;
    SELECT count(ht.homework_id) INTO v_n FROM public.homework_time ht;
    IF v_n <> e_time THEN RAISE EXCEPTION 'check: homework time % vs %', v_n, e_time; END IF;
    v_blocked := false;
    BEGIN PERFORM given_answer FROM public.reviews LIMIT 1; EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'check: answer text still readable'; END IF;
    v_blocked := false;
    BEGIN PERFORM given FROM public.quiz_answers LIMIT 1; EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'check: quiz answer text still readable'; END IF;
    PERFORM student_id, q_idx, correct, points FROM public.quiz_answers LIMIT 1;
    RESET ROLE;
  END LOOP;

  -- A signed-in account without the teacher role gets no teacher access, even to rows it would own.
  SELECT p.id INTO v_student FROM public.profiles p JOIN public.user_roles r ON r.user_id = p.id AND r.role = 'student'
   WHERE p.class_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.user_roles x WHERE x.user_id = p.id AND x.role = 'teacher') LIMIT 1;
  IF v_student IS NOT NULL THEN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_student, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_n FROM public.classes;
    IF v_n > 1 THEN RAISE EXCEPTION 'check: student sees % classes', v_n; END IF;
    SELECT count(*) INTO v_n FROM public.list_folders;
    IF v_n <> 0 THEN RAISE EXCEPTION 'check: student sees folders'; END IF;
    SELECT count(r.id) INTO v_n FROM public.reviews r WHERE r.student_id <> v_student;
    IF v_n <> 0 THEN RAISE EXCEPTION 'check: student sees other reviews'; END IF;
    IF (SELECT bool_or(public.owns_list(l.id)) FROM (SELECT id FROM public.vocab_lists) l) THEN RAISE EXCEPTION 'check: student owns a list'; END IF;
    RESET ROLE;
  END IF;
  PERFORM set_config('request.jwt.claims', '', true);
END $check$;