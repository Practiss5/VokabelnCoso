ALTER TABLE public.vocab_lists ADD COLUMN is_shared boolean NOT NULL DEFAULT false;
CREATE INDEX vocab_lists_shared_grade_idx ON public.vocab_lists(school_grade, created_at DESC, id) WHERE is_shared;
CREATE OR REPLACE FUNCTION public.set_school_list_shared(_list uuid, _shared boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'teacher') THEN RAISE EXCEPTION 'Réservé aux enseignants approuvés' USING ERRCODE='42501'; END IF;
 UPDATE public.vocab_lists SET is_shared = _shared WHERE id=_list AND teacher_id=auth.uid();
 IF NOT FOUND THEN RAISE EXCEPTION 'Liste indisponible' USING ERRCODE='42501'; END IF;
END $$;
CREATE OR REPLACE FUNCTION public.school_shared_lists(_grade text DEFAULT NULL, _offset integer DEFAULT 0) RETURNS TABLE(id uuid, title text, description text, level text, school_grade text, author text, word_count bigint, is_mine boolean) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'teacher') THEN RAISE EXCEPTION 'Réservé aux enseignants approuvés' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT l.id,l.title,l.description,l.level,l.school_grade,coalesce(nullif(p.full_name,''),'Enseignant'),(SELECT count(*) FROM public.words w WHERE w.list_id=l.id),l.teacher_id=auth.uid()
 FROM public.vocab_lists l LEFT JOIN public.profiles p ON p.id=l.teacher_id
 WHERE l.is_shared AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=l.teacher_id AND r.role='teacher') AND (_grade IS NULL OR l.school_grade=_grade OR (_grade='unclassified' AND l.school_grade IS NULL))
 ORDER BY l.created_at DESC,l.id LIMIT 24 OFFSET greatest(0,least(coalesce(_offset,0),100000));
END $$;
CREATE OR REPLACE FUNCTION public.school_shared_words(_list uuid, _offset integer DEFAULT 0) RETURNS TABLE(german text,french text,example_de text,example_fr text) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'teacher') OR NOT EXISTS(SELECT 1 FROM public.vocab_lists l JOIN public.user_roles r ON r.user_id=l.teacher_id AND r.role='teacher' WHERE l.id=_list AND l.is_shared) THEN RAISE EXCEPTION 'Liste indisponible' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT w.german,w.french,w.example_de,w.example_fr FROM public.words w WHERE w.list_id=_list ORDER BY w.created_at,w.id LIMIT 50 OFFSET greatest(0,least(coalesce(_offset,0),100000));
END $$;
CREATE OR REPLACE FUNCTION public.copy_school_list(_list uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE src public.vocab_lists; new_list uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'teacher') THEN RAISE EXCEPTION 'Réservé aux enseignants approuvés' USING ERRCODE='42501'; END IF;
 SELECT l.* INTO src FROM public.vocab_lists l WHERE l.id=_list AND l.is_shared AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=l.teacher_id AND r.role='teacher') FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Liste indisponible' USING ERRCODE='42501'; END IF;
 INSERT INTO public.vocab_lists(teacher_id,title,description,level,school_grade,is_shared) VALUES(auth.uid(),src.title,src.description,src.level,src.school_grade,false) RETURNING id INTO new_list;
 INSERT INTO public.words(list_id,german,french,example_de,example_fr) SELECT new_list,w.german,w.french,w.example_de,w.example_fr FROM public.words w WHERE w.list_id=src.id ORDER BY w.created_at,w.id;
 RETURN new_list;
END $$;
REVOKE ALL ON FUNCTION public.set_school_list_shared(uuid,boolean),public.school_shared_lists(text,integer),public.school_shared_words(uuid,integer),public.copy_school_list(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_school_list_shared(uuid,boolean),public.school_shared_lists(text,integer),public.school_shared_words(uuid,integer),public.copy_school_list(uuid) TO authenticated,service_role;