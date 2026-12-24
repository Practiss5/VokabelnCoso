CREATE TABLE public.deleted_word_reviews (
 id uuid PRIMARY KEY,
 student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 word_id uuid NOT NULL,
 list_id uuid NOT NULL REFERENCES public.vocab_lists(id) ON DELETE CASCADE,
 mode text NOT NULL,
 correct boolean NOT NULL,
 created_at timestamptz NOT NULL,
 homework_id uuid REFERENCES public.homeworks(id) ON DELETE SET NULL,
 error_type text
);
GRANT SELECT ON public.deleted_word_reviews TO authenticated;
GRANT ALL ON public.deleted_word_reviews TO service_role;
ALTER TABLE public.deleted_word_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Students read own preserved answers" ON public.deleted_word_reviews FOR SELECT TO authenticated USING (student_id=(select auth.uid()));
CREATE POLICY "Teachers read class preserved answers" ON public.deleted_word_reviews FOR SELECT TO authenticated USING (public.is_teacher_of_student(student_id));
CREATE INDEX deleted_word_reviews_student_created_idx ON public.deleted_word_reviews(student_id,created_at,id);
CREATE INDEX deleted_word_reviews_list_idx ON public.deleted_word_reviews(list_id);
CREATE INDEX deleted_word_reviews_homework_idx ON public.deleted_word_reviews(homework_id);
CREATE INDEX deleted_word_reviews_word_idx ON public.deleted_word_reviews(word_id);

CREATE OR REPLACE FUNCTION public.preserve_reviews_before_word_delete()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
 INSERT INTO public.deleted_word_reviews(id,student_id,word_id,list_id,mode,correct,created_at,homework_id,error_type)
 SELECT r.id,r.student_id,r.word_id,OLD.list_id,r.mode,r.correct,r.created_at,r.homework_id,r.error_type
 FROM public.reviews r WHERE r.word_id=OLD.id ON CONFLICT(id) DO NOTHING;
 RETURN OLD;
END $function$;
REVOKE ALL ON FUNCTION public.preserve_reviews_before_word_delete() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER preserve_reviews_before_word_delete BEFORE DELETE ON public.words FOR EACH ROW EXECUTE FUNCTION public.preserve_reviews_before_word_delete();

DO $migration$
DECLARE d text;n text;before_done text;after_done text;
BEGIN
 SELECT md5(coalesce(string_agg(h.id::text||':'||p.id::text||':'||public.student_homework_done(p.id,h.id,NULL)::text,',' ORDER BY h.id,p.id),'')) INTO before_done
 FROM public.homeworks h JOIN public.profiles p ON p.class_id=h.class_id WHERE public.homework_targets_student(p.id,h.student_ids);
 d:=pg_get_functiondef('public.student_homework_group_done(uuid,uuid,timestamptz,timestamptz,uuid[],jsonb,numeric,boolean,timestamptz)'::regprocedure);
 n:=replace(d,'FROM public.reviews r','FROM (SELECT id,student_id,word_id,mode,correct,created_at,homework_id FROM public.reviews UNION ALL SELECT id,student_id,word_id,mode,correct,created_at,homework_id FROM public.deleted_word_reviews) r');
 IF n=d THEN RAISE EXCEPTION 'Homework review source not found'; END IF;
 EXECUTE n;
 d:=pg_get_functiondef('public.student_homework_done(uuid,uuid,timestamptz)'::regprocedure);
 n:=replace(d,'public.student_homework_done(','public.student_homework_done_for_words(');
 n:=replace(n,'(_student uuid, _homework uuid, _cutoff','(_student uuid, _homework uuid, _words uuid[], _cutoff');
 n:=replace(n,$old$  SELECT array_agg(w.id ORDER BY w.created_at, w.id) INTO v_words
  FROM public.words w
  WHERE w.list_id = v_hw.list_id
    AND (
      v_hw.word_ids IS NULL
      OR cardinality(v_hw.word_ids) = 0
      OR w.id = any(v_hw.word_ids)
    );$old$,'  v_words := _words;');
 IF strpos(n,'v_words := _words;')=0 THEN RAISE EXCEPTION 'Homework word selection not found'; END IF;
 EXECUTE n;
 REVOKE ALL ON FUNCTION public.student_homework_done_for_words(uuid,uuid,uuid[],timestamptz) FROM PUBLIC,anon,authenticated;
 GRANT EXECUTE ON FUNCTION public.student_homework_done_for_words(uuid,uuid,uuid[],timestamptz) TO service_role;
 -- The original public/service-only entry point retains its grants and class/recipient guards.
 EXECUTE $ddl$
 CREATE OR REPLACE FUNCTION public.student_homework_done(_student uuid,_homework uuid,_cutoff timestamptz DEFAULT NULL)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
 AS $body$
 DECLARE h public.homeworks%ROWTYPE;remaining uuid[];
 BEGIN
  SELECT hw.* INTO h FROM public.homeworks hw JOIN public.profiles p ON p.class_id=hw.class_id
  WHERE hw.id=_homework AND p.id=_student AND public.homework_targets_student(_student,hw.student_ids);
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT array_agg(w.id ORDER BY w.created_at,w.id) INTO remaining FROM public.words w
  WHERE w.list_id=h.list_id AND (h.word_ids IS NULL OR cardinality(h.word_ids)=0 OR w.id=ANY(h.word_ids));
  -- A completed frozen selection remains complete, using the preserved answers of removed words.
  IF coalesce(cardinality(h.word_ids),0)>0 AND public.student_homework_done_for_words(_student,_homework,h.word_ids,_cutoff) THEN RETURN true; END IF;
  RETURN public.student_homework_done_for_words(_student,_homework,remaining,_cutoff);
 END $body$;
 $ddl$;
 SELECT md5(coalesce(string_agg(h.id::text||':'||p.id::text||':'||public.student_homework_done(p.id,h.id,NULL)::text,',' ORDER BY h.id,p.id),'')) INTO after_done
 FROM public.homeworks h JOIN public.profiles p ON p.class_id=h.class_id WHERE public.homework_targets_student(p.id,h.student_ids);
 IF before_done IS DISTINCT FROM after_done THEN RAISE EXCEPTION 'Existing completed homework changed'; END IF;
END $migration$;