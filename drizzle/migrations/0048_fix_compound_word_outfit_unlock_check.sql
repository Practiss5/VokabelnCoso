CREATE OR REPLACE FUNCTION public.student_outfit_unlocks(_student uuid)
RETURNS text[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_class uuid;
  v_unlocked text[] := '{}';
  v_reviews integer := 0;
  v_streak integer := 0;
  v_day date := current_date;
  v_day_count integer;
  v_hw record;
  v_done boolean;
  v_on_time boolean;
  v_homeworks_done integer := 0;
  v_early integer := 0;
  v_run integer := 0;
  v_on_time_run integer := 0;
  v_duels integer := 0;
  v_mastered integer := 0;
  v_distinct_lists integer := 0;
  v_tenace integer := 0;
  v_gender integer := 0;
  v_umlaut integer := 0;
  v_compound integer := 0;
  v_ear integer := 0;
  v_polyglot integer := 0;
  v_sprint integer := 0;
  v_perfect integer := 0;
  v_pen integer := 0;
  v_match integer := 0;
  v_badge_count integer := 0;
BEGIN
  SELECT p.class_id INTO v_class FROM public.profiles p WHERE p.id = _student;
  SELECT count(*) INTO v_reviews FROM public.reviews r WHERE r.student_id = _student;

  SELECT count(*) INTO v_day_count FROM public.reviews r
  WHERE r.student_id = _student AND r.created_at::date = v_day;
  IF v_day_count < 20 THEN v_day := v_day - 1; END IF;
  LOOP
    SELECT count(*) INTO v_day_count FROM public.reviews r
    WHERE r.student_id = _student AND r.created_at::date = v_day;
    EXIT WHEN v_day_count < 20;
    v_streak := v_streak + 1;
    v_day := v_day - 1;
  END LOOP;

  FOR v_hw IN
    SELECT h.id, h.due_at FROM public.homeworks h
    WHERE h.class_id = v_class ORDER BY h.due_at, h.id
  LOOP
    v_done := public.student_homework_done(_student, v_hw.id, NULL);
    v_on_time := public.student_homework_done(_student, v_hw.id, v_hw.due_at);
    IF v_done THEN v_homeworks_done := v_homeworks_done + 1; END IF;
    IF public.student_homework_done(_student, v_hw.id, v_hw.due_at - interval '24 hours') THEN
      v_early := v_early + 1;
    END IF;
    IF v_hw.due_at < now() OR v_on_time THEN
      IF v_on_time THEN
        v_run := v_run + 1;
        v_on_time_run := greatest(v_on_time_run, v_run);
      ELSE
        v_run := 0;
      END IF;
    END IF;
  END LOOP;

  SELECT count(*) INTO v_duels
  FROM public.duel_players me
  JOIN public.duel_players o ON o.duel_id = me.duel_id AND o.student_id <> me.student_id
  WHERE me.student_id = _student AND me.finished AND o.finished
    AND (me.score > o.score OR (me.score = o.score AND me.total_ms < o.total_ms));

  SELECT count(*) INTO v_mastered
  FROM public.list_assignments la
  WHERE la.class_id = v_class
    AND EXISTS (SELECT 1 FROM public.words w WHERE w.list_id = la.list_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.words w
      WHERE w.list_id = la.list_id AND NOT (
        EXISTS (SELECT 1 FROM public.reviews r WHERE r.student_id = _student AND r.word_id = w.id AND r.correct AND r.mode IN ('typing','context'))
        AND EXISTS (SELECT 1 FROM public.reviews r WHERE r.student_id = _student AND r.word_id = w.id AND r.correct AND r.mode IN ('choice','choice_de_fr','choice_fr_de'))
        AND EXISTS (SELECT 1 FROM public.reviews r WHERE r.student_id = _student AND r.word_id = w.id AND r.correct AND r.mode IN ('listen_de_fr','listen_fr_de'))
      )
    );

  SELECT count(*) INTO v_distinct_lists
  FROM public.list_assignments la
  WHERE la.class_id = v_class
    AND EXISTS (
      SELECT 1 FROM public.words w JOIN public.reviews r ON r.word_id = w.id
      WHERE w.list_id = la.list_id AND r.student_id = _student
    );

  WITH ordered AS (
    SELECT r.word_id, r.correct,
      lag(r.correct) OVER (PARTITION BY r.word_id ORDER BY r.created_at, r.id) AS previous
    FROM public.reviews r WHERE r.student_id = _student
  )
  SELECT count(*) INTO v_tenace FROM ordered WHERE correct AND previous = false;

  WITH scoped AS (
    SELECT r.created_at, r.id,
      (r.correct AND coalesce(r.error_type, '') <> 'article') AS ok
    FROM public.reviews r
    JOIN public.words w ON w.id = r.word_id
    JOIN public.list_assignments la ON la.list_id = w.list_id AND la.class_id = v_class
    WHERE r.student_id = _student
      AND r.mode IN ('typing','speaking','context')
      AND w.german ~* '^(der|die|das)[[:space:]]'
  ), grouped AS (
    SELECT ok, sum(CASE WHEN ok THEN 0 ELSE 1 END) OVER (ORDER BY created_at, id) AS grp
    FROM scoped
  ), runs AS (
    SELECT count(*) AS n FROM grouped WHERE ok GROUP BY grp
  )
  SELECT coalesce(max(n), 0) INTO v_gender FROM runs;

  SELECT count(*) INTO v_umlaut
  FROM public.reviews r
  JOIN public.words w ON w.id = r.word_id
  JOIN public.list_assignments la ON la.list_id = w.list_id AND la.class_id = v_class
  WHERE r.student_id = _student AND r.mode = 'typing' AND r.correct AND w.german ~* '[äöüß]';

  SELECT count(*) INTO v_compound
  FROM public.reviews r
  JOIN public.words w ON w.id = r.word_id
  JOIN public.list_assignments la ON la.list_id = w.list_id AND la.class_id = v_class
  WHERE r.student_id = _student AND r.mode = 'typing' AND r.correct
    AND length(regexp_replace((regexp_match(w.german, '^(der|die|das)[[:space:]]+([^[:space:],(]+)', 'i'))[2], '[^[:alpha:]]', '', 'g')) >= 12;

  WITH scoped AS (
    SELECT r.created_at, r.id, r.correct AS ok
    FROM public.reviews r
    WHERE r.student_id = _student AND r.mode IN ('listen_de_fr','listen_fr_de','listen','dictation')
  ), grouped AS (
    SELECT ok, sum(CASE WHEN ok THEN 0 ELSE 1 END) OVER (ORDER BY created_at, id) AS grp
    FROM scoped
  ), runs AS (
    SELECT count(*) AS n FROM grouped WHERE ok GROUP BY grp
  )
  SELECT coalesce(max(n), 0) INTO v_ear FROM runs;

  WITH first_spoken AS (
    SELECT DISTINCT ON (r.word_id) r.word_id, r.correct
    FROM public.reviews r
    WHERE r.student_id = _student AND r.mode = 'speaking'
    ORDER BY r.word_id, r.created_at, r.id
  )
  SELECT count(*) INTO v_polyglot FROM first_spoken WHERE correct;

  WITH qcm AS (
    SELECT r.created_at, r.id, r.correct,
      row_number() OVER (ORDER BY r.created_at, r.id) AS rn
    FROM public.reviews r
    WHERE r.student_id = _student AND r.mode IN ('choice','choice_de_fr','choice_fr_de')
  ), windows AS (
    SELECT q.rn,
      count(*) OVER (ORDER BY q.created_at, q.id ROWS BETWEEN 9 PRECEDING AND CURRENT ROW) AS n,
      bool_and(q.correct) OVER (ORDER BY q.created_at, q.id ROWS BETWEEN 9 PRECEDING AND CURRENT ROW) AS all_ok,
      q.created_at - min(q.created_at) OVER (ORDER BY q.created_at, q.id ROWS BETWEEN 9 PRECEDING AND CURRENT ROW) AS elapsed
    FROM qcm q
  )
  SELECT count(*) INTO v_sprint FROM windows WHERE n = 10 AND all_ok AND elapsed <= interval '25 seconds';

  WITH marked AS (
    SELECT r.created_at, r.id, r.mode, r.correct,
      CASE WHEN lag(r.created_at) OVER (ORDER BY r.created_at, r.id) IS NULL
        OR r.created_at - lag(r.created_at) OVER (ORDER BY r.created_at, r.id) > interval '10 minutes'
        THEN 1 ELSE 0 END AS fresh
    FROM public.reviews r WHERE r.student_id = _student
  ), grouped AS (
    SELECT *, sum(fresh) OVER (ORDER BY created_at, id) AS session_id FROM marked
  ), stats AS (
    SELECT session_id, count(*) AS n, bool_and(correct) AS all_ok,
      bool_and(mode = 'typing') AS all_typing
    FROM grouped GROUP BY session_id
  )
  SELECT
    coalesce(sum(CASE WHEN n >= 20 AND all_ok THEN 1 ELSE 0 END), 0),
    coalesce(sum(CASE WHEN n >= 10 AND all_ok AND all_typing THEN 1 ELSE 0 END), 0)
  INTO v_perfect, v_pen FROM stats;

  SELECT coalesce(max(ms.best_run), 0) INTO v_match
  FROM public.match_sessions ms WHERE ms.student_id = _student;

  v_badge_count :=
    (CASE WHEN v_streak >= 3 THEN 1 ELSE 0 END) +
    (CASE WHEN v_early >= 1 THEN 1 ELSE 0 END) +
    (CASE WHEN v_tenace >= 1 THEN 1 ELSE 0 END) +
    (CASE WHEN v_reviews >= 100 THEN 1 ELSE 0 END) +
    (CASE WHEN v_gender >= 30 THEN 1 ELSE 0 END) +
    (CASE WHEN v_umlaut >= 50 THEN 1 ELSE 0 END) +
    (CASE WHEN v_compound >= 40 THEN 1 ELSE 0 END) +
    (CASE WHEN v_ear >= 20 THEN 1 ELSE 0 END) +
    (CASE WHEN v_polyglot >= 10 THEN 1 ELSE 0 END) +
    (CASE WHEN v_sprint >= 1 THEN 1 ELSE 0 END) +
    (CASE WHEN v_perfect >= 1 THEN 1 ELSE 0 END) +
    (CASE WHEN v_pen >= 1 THEN 1 ELSE 0 END) +
    (CASE WHEN v_match >= 15 THEN 1 ELSE 0 END);

  IF v_homeworks_done >= 1 THEN v_unlocked := array_append(v_unlocked, 'cap'); END IF;
  IF v_reviews >= 100 THEN v_unlocked := array_append(v_unlocked, 'tyrol'); END IF;
  IF v_streak >= 5 THEN v_unlocked := array_append(v_unlocked, 'bonnet'); END IF;
  IF v_ear >= 20 THEN v_unlocked := array_append(v_unlocked, 'dj'); END IF;
  IF v_gender >= 30 THEN v_unlocked := array_append(v_unlocked, 'crown'); END IF;
  IF v_duels >= 1 OR v_sprint >= 1 THEN v_unlocked := array_append(v_unlocked, 'aviator'); END IF;
  IF v_reviews >= 500 THEN v_unlocked := array_append(v_unlocked, 'sport'); END IF;
  IF v_umlaut >= 50 THEN v_unlocked := array_append(v_unlocked, 'monocle'); END IF;
  IF v_early >= 1 THEN v_unlocked := array_append(v_unlocked, 'scarf'); END IF;
  IF v_perfect >= 1 THEN v_unlocked := array_append(v_unlocked, 'bow'); END IF;
  IF v_on_time_run >= 3 THEN v_unlocked := array_append(v_unlocked, 'vest'); END IF;
  IF v_mastered >= 1 THEN v_unlocked := v_unlocked || array['tshirt','forest']; END IF;
  IF v_compound >= 40 THEN v_unlocked := array_append(v_unlocked, 'apron'); END IF;
  IF v_reviews >= 1000 THEN v_unlocked := array_append(v_unlocked, 'medal'); END IF;
  IF v_reviews >= 200 THEN v_unlocked := array_append(v_unlocked, 'pretzel'); END IF;
  IF v_sprint >= 1 THEN v_unlocked := array_append(v_unlocked, 'flag'); END IF;
  IF v_pen >= 1 THEN v_unlocked := array_append(v_unlocked, 'quill'); END IF;
  IF v_polyglot >= 10 THEN v_unlocked := array_append(v_unlocked, 'mic'); END IF;
  IF v_streak >= 3 THEN v_unlocked := array_append(v_unlocked, 'mug'); END IF;
  IF v_reviews >= 1500 THEN v_unlocked := array_append(v_unlocked, 'matterhorn'); END IF;
  IF v_distinct_lists >= 5 THEN v_unlocked := array_append(v_unlocked, 'board'); END IF;
  IF v_badge_count >= 8 THEN v_unlocked := array_append(v_unlocked, 'castle'); END IF;
  IF v_streak >= 15 THEN v_unlocked := array_append(v_unlocked, 'aurora'); END IF;
  RETURN v_unlocked;
END;
$function$;