ALTER TABLE public.homeworks ADD COLUMN student_ids uuid[];
COMMENT ON COLUMN public.homeworks.student_ids IS 'Students this homework is given to; NULL = the whole class.';

ALTER POLICY "student reads class homeworks" ON public.homeworks
  USING (class_id = public.my_class_id() AND (student_ids IS NULL OR auth.uid() = ANY(student_ids)));

CREATE OR REPLACE FUNCTION public.freeze_homework_words()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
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

DO $migration$
DECLARE d text; n text;
BEGIN
  -- Answers are tagged only for a homework given to this student.
  d := pg_get_functiondef('public.record_verified_answer(uuid,uuid,text,boolean,text,text,uuid)'::regprocedure);
  n := replace(d, 'and h.archived_at is null', 'and h.archived_at is null and (h.student_ids is null or _student = any(h.student_ids))');
  IF n = d THEN RAISE EXCEPTION 'record_verified_answer: pattern not found'; END IF;
  EXECUTE n;

  -- Time is counted only for a homework given to this student.
  d := pg_get_functiondef('public.add_homework_time(uuid,integer)'::regprocedure);
  n := replace(d, 'WHERE id = _hw AND class_id = my_class_id())', 'WHERE id = _hw AND class_id = my_class_id() AND (student_ids IS NULL OR auth.uid() = ANY(student_ids)))');
  IF n = d THEN RAISE EXCEPTION 'add_homework_time: pattern not found'; END IF;
  EXECUTE n;

  -- A homework not given to the student is never "done" by them.
  d := pg_get_functiondef('public.student_homework_done(uuid,uuid,timestamptz)'::regprocedure);
  n := replace(d, 'WHERE h.id = _homework AND p.id = _student;', 'WHERE h.id = _homework AND p.id = _student AND (h.student_ids IS NULL OR _student = ANY(h.student_ids));');
  IF n = d THEN RAISE EXCEPTION 'student_homework_done: pattern not found'; END IF;
  EXECUTE n;

  -- Rewards ignore homeworks given to other students (no broken on-time run).
  d := pg_get_functiondef('public.student_outfit_unlocks(uuid)'::regprocedure);
  n := replace(d, 'WHERE h.class_id = v_class ORDER BY h.due_at, h.id', 'WHERE h.class_id = v_class AND (h.student_ids IS NULL OR _student = ANY(h.student_ids)) ORDER BY h.due_at, h.id');
  IF n = d THEN RAISE EXCEPTION 'student_outfit_unlocks: pattern not found'; END IF;
  EXECUTE n;
END $migration$;