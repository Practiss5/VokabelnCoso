CREATE OR REPLACE FUNCTION public.student_homework_group_done(_student uuid, _homework uuid, _created timestamptz, _due timestamptz, _words uuid[], _needs jsonb, _pct numeric, _coverage boolean, _cutoff timestamptz DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
 v_need jsonb;
 v_got integer;
 v_covered integer;
 v_total integer := coalesce(cardinality(_words),0);
 v_plural boolean;
BEGIN
 IF v_total = 0 THEN RETURN false; END IF;
 SELECT coalesce(h.requirements->'require_plural' = 'true'::jsonb,false) INTO v_plural FROM public.homeworks h WHERE h.id = _homework;
 FOR v_need IN SELECT value FROM jsonb_array_elements(_needs) LOOP
  WITH per_word AS (
   SELECT w.id, a.ok, a.attempts >= CASE WHEN a.missed THEN 2 ELSE 1 END AS covered
   FROM unnest(_words) AS w(id)
   CROSS JOIN LATERAL (
    SELECT count(r.id) AS attempts, coalesce(bool_or(r.correct),false) AS ok, coalesce(bool_or(NOT r.correct),false) AS missed
    FROM public.reviews r
    WHERE r.student_id = _student AND r.word_id = w.id
     AND r.mode IN (SELECT jsonb_array_elements_text(v_need))
     AND (r.homework_id = _homework OR (r.homework_id IS NULL AND r.created_at >= _created AND r.created_at <= _due AND NOT (coalesce(v_plural,false) AND r.mode = 'typing')))
     AND (_cutoff IS NULL OR r.created_at <= _cutoff)
   ) a
  )
  SELECT count(*) FILTER (WHERE ok), count(*) FILTER (WHERE covered) INTO v_got,v_covered FROM per_word;
  IF v_got < ceil(v_total * _pct / 100.0) OR (_coverage AND v_covered < v_total) THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
END;
$function$;