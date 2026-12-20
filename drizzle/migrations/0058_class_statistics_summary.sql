CREATE INDEX IF NOT EXISTS profiles_class_id_idx ON public.profiles(class_id);
CREATE FUNCTION public.class_statistics_summary(_class uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE result jsonb;
BEGIN
IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.classes WHERE id=_class AND teacher_id=auth.uid()) THEN RAISE EXCEPTION 'Class access denied' USING ERRCODE='42501'; END IF;
WITH students AS MATERIALIZED (SELECT id FROM public.profiles WHERE class_id=_class),
r AS MATERIALIZED (SELECT student_id,word_id,correct,created_at,error_type FROM public.reviews WHERE student_id IN (SELECT id FROM students)),
review_totals AS (SELECT student_id,count(*) total,round(100.0*count(*) FILTER (WHERE correct)/count(*)) rate,max(created_at) last FROM r GROUP BY student_id),
word_steps AS (SELECT student_id,word_id,bool_or(skill='writing' AND step>=3) writing,bool_or(skill IN ('recognition','translation') AND step>=3) recognition FROM public.skill_progress WHERE student_id IN (SELECT id FROM students) GROUP BY student_id,word_id),
progress AS (SELECT student_id,count(*) seen,count(*) FILTER (WHERE writing AND recognition) mastered FROM word_steps GROUP BY student_id),
times AS (SELECT student_id,jsonb_agg(jsonb_build_object('list',list_id,'seconds',seconds)) time FROM public.study_time WHERE student_id IN (SELECT id FROM students) GROUP BY student_id),
summary AS (SELECT s.id,coalesce(t.total,0) total,t.rate,t.last,coalesce(p.seen,0) seen,coalesce(p.mastered,0) mastered,coalesce(tm.time,'[]'::jsonb) time FROM students s LEFT JOIN review_totals t ON t.student_id=s.id LEFT JOIN progress p ON p.student_id=s.id LEFT JOIN times tm ON tm.student_id=s.id),
word_totals AS (SELECT word_id,count(*) FILTER (WHERE correct) ok,count(*) FILTER (WHERE NOT correct) ko,count(DISTINCT student_id) FILTER (WHERE NOT correct) students FROM r GROUP BY word_id HAVING count(*) FILTER (WHERE NOT correct)>0),
errors AS (SELECT word_id,jsonb_object_agg(error_type,n) errs FROM (SELECT word_id,error_type,count(*) n FROM r WHERE NOT correct AND error_type IS NOT NULL GROUP BY word_id,error_type) e GROUP BY word_id),
hard AS (SELECT w.id,w.german,w.french,t.ok,t.ko,t.students,coalesce(e.errs,'{}'::jsonb) errs FROM word_totals t JOIN public.words w ON w.id=t.word_id LEFT JOIN errors e ON e.word_id=t.word_id ORDER BY t.ko DESC,t.ok::numeric/(t.ok+t.ko),w.id LIMIT 10)
SELECT jsonb_build_object('rows',coalesce((SELECT jsonb_agg(to_jsonb(summary)) FROM summary),'[]'::jsonb),'hard',coalesce((SELECT jsonb_agg(to_jsonb(hard)) FROM hard),'[]'::jsonb)) INTO result;
RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.class_statistics_summary(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.class_statistics_summary(uuid) TO authenticated;