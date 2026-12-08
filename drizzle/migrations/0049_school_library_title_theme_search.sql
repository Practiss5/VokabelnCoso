CREATE OR REPLACE FUNCTION public.school_search_shared_lists(_search text DEFAULT '', _grade text DEFAULT NULL, _offset integer DEFAULT 0)
RETURNS TABLE(id uuid, title text, description text, level text, school_grade text, author text, word_count bigint, is_mine boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE term text := lower(btrim(coalesce(_search, '')));
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'teacher') THEN
  RAISE EXCEPTION 'Réservé aux enseignants approuvés' USING ERRCODE = '42501';
 END IF;
 RETURN QUERY
 SELECT l.id, l.title, l.description, l.level, l.school_grade,
 coalesce(nullif(p.full_name, ''), 'Enseignant'),
 (SELECT count(*) FROM public.words w WHERE w.list_id = l.id), l.teacher_id = auth.uid()
 FROM public.vocab_lists l LEFT JOIN public.profiles p ON p.id = l.teacher_id
 WHERE l.is_shared
 AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id = l.teacher_id AND r.role = 'teacher')
 AND (_grade IS NULL OR l.school_grade = _grade OR (_grade = 'unclassified' AND l.school_grade IS NULL))
 AND (term = '' OR strpos(lower(l.title), term) > 0 OR strpos(lower(coalesce(l.description, '')), term) > 0)
 ORDER BY l.created_at DESC, l.id LIMIT 24 OFFSET greatest(0, least(coalesce(_offset, 0), 100000));
END $$;
REVOKE ALL ON FUNCTION public.school_search_shared_lists(text,text,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.school_search_shared_lists(text,text,integer) TO authenticated, service_role;
COMMENT ON FUNCTION public.school_shared_lists(text,integer) IS 'DEPRECATED: application uses school_search_shared_lists; retained for previously published clients.';