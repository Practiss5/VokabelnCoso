CREATE OR REPLACE FUNCTION public.student_homework_group_done(
  _student uuid,
  _homework uuid,
  _created timestamptz,
  _due timestamptz,
  _words uuid[],
  _needs jsonb,
  _pct numeric,
  _coverage boolean,
  _cutoff timestamptz DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_need jsonb;
  v_got integer;
  v_covered integer;
  v_total integer := coalesce(cardinality(_words), 0);
BEGIN
  IF v_total = 0 THEN RETURN false; END IF;

  FOR v_need IN SELECT value FROM jsonb_array_elements(_needs) LOOP
    WITH per_word AS (
      SELECT
        w.id,
        a.ok,
        a.attempts >= CASE WHEN a.missed THEN 2 ELSE 1 END AS covered
      FROM unnest(_words) AS w(id)
      CROSS JOIN LATERAL (
        SELECT
          count(r.id) AS attempts,
          coalesce(bool_or(r.correct), false) AS ok,
          coalesce(bool_or(NOT r.correct), false) AS missed
        FROM public.reviews r
        WHERE r.student_id = _student
          AND r.word_id = w.id
          AND r.mode IN (SELECT jsonb_array_elements_text(v_need))
          AND (
            r.homework_id = _homework
            OR (r.homework_id IS NULL AND r.created_at >= _created AND r.created_at <= _due)
          )
          AND (_cutoff IS NULL OR r.created_at <= _cutoff)
      ) a
    )
    SELECT
      count(*) FILTER (WHERE ok),
      count(*) FILTER (WHERE covered)
    INTO v_got, v_covered
    FROM per_word;

    IF v_got < ceil(v_total * _pct / 100.0)
       OR (_coverage AND v_covered < v_total) THEN
      RETURN false;
    END IF;
  END LOOP;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.student_homework_done(
  _student uuid,
  _homework uuid,
  _cutoff timestamptz DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_hw public.homeworks%ROWTYPE;
  v_words uuid[];
  v_mode text;
  v_raw text;
  v_pct numeric;
  v_needs jsonb;
  v_custom boolean := false;
  v_modes text[] := array['flashcard','choice','choice_de_fr','choice_fr_de','listen_de_fr','listen_fr_de','speaking','typing','context'];
BEGIN
  SELECT h.* INTO v_hw
  FROM public.homeworks h
  JOIN public.profiles p ON p.class_id = h.class_id
  WHERE h.id = _homework AND p.id = _student;
  IF NOT FOUND THEN RETURN false; END IF;

  SELECT array_agg(w.id ORDER BY w.created_at, w.id) INTO v_words
  FROM public.words w
  WHERE w.list_id = v_hw.list_id
    AND (
      v_hw.word_ids IS NULL
      OR cardinality(v_hw.word_ids) = 0
      OR w.id = any(v_hw.word_ids)
    );
  IF coalesce(cardinality(v_words), 0) = 0 THEN RETURN false; END IF;

  FOREACH v_mode IN ARRAY v_modes LOOP
    v_raw := nullif(btrim(v_hw.requirements ->> v_mode), '');
    v_pct := NULL;
    IF v_raw IS NOT NULL AND v_raw ~ '^([0-9]+([.,][0-9]+)?|[.,][0-9]+)$' THEN
      v_pct := replace(v_raw, ',', '.')::numeric;
      IF v_pct > 0 THEN
        IF v_pct <= 1 THEN v_pct := v_pct * 100; END IF;
        v_pct := least(100, greatest(60, round(v_pct / 10.0) * 10));
      ELSE
        v_pct := NULL;
      END IF;
    END IF;

    IF v_pct IS NOT NULL THEN
      v_custom := true;
      IF v_mode = 'choice' THEN
        CASE v_hw.requirements ->> 'choice_dir'
          WHEN 'fr_de' THEN v_needs := '["choice","choice_fr_de"]'::jsonb;
          WHEN 'de_fr' THEN v_needs := '["choice","choice_de_fr"]'::jsonb;
          ELSE v_needs := NULL;
        END CASE;
        IF v_needs IS NOT NULL THEN
          v_needs := jsonb_build_array(v_needs);
        ELSE
          v_needs := '[["choice","choice_de_fr"],["choice","choice_fr_de"]]'::jsonb;
        END IF;
      ELSE
        v_needs := jsonb_build_array(jsonb_build_array(v_mode));
      END IF;

      IF NOT public.student_homework_group_done(
        _student, _homework, v_hw.created_at, v_hw.due_at, v_words,
        v_needs, v_pct, coalesce(v_hw.coverage_rule, true), _cutoff
      ) THEN RETURN false; END IF;
    END IF;
  END LOOP;

  IF NOT v_custom THEN
    IF NOT public.student_homework_group_done(
      _student, _homework, v_hw.created_at, v_hw.due_at, v_words,
      '[["choice","choice_de_fr","choice_fr_de","listen_de_fr","listen_fr_de","speaking","typing","context"]]'::jsonb,
      80, coalesce(v_hw.coverage_rule, true), _cutoff
    ) THEN RETURN false; END IF;
    IF NOT public.student_homework_group_done(
      _student, _homework, v_hw.created_at, v_hw.due_at, v_words,
      '[["typing","context"]]'::jsonb,
      60, coalesce(v_hw.coverage_rule, true), _cutoff
    ) THEN RETURN false; END IF;
  END IF;
  RETURN true;
END;
$function$;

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

  -- Flamme: at least 20 saved answers per consecutive day, ending today or yesterday.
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

  -- Homework completion, early completion and the current on-time run.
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
    AND length(regexp_replace((regexp_match(w.german, '^(?i)(der|die|das)[[:space:]]+([^[:space:],(]+)'))[2], '[^[:alpha:]]', '', 'g')) >= 12;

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

REVOKE ALL ON FUNCTION public.student_homework_group_done(uuid,uuid,timestamptz,timestamptz,uuid[],jsonb,numeric,boolean,timestamptz) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.student_homework_done(uuid,uuid,timestamptz) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.student_outfit_unlocks(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.save_my_outfit(_outfit jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_mascot text;
  v_clean jsonb;
  v_slot text;
  v_item text;
  v_slots text[] := array['hat','eyes','neck','hand','bg'];
  v_items text[] := array['cap','tyrol','bonnet','dj','crown','aviator','sport','monocle','scarf','bow','vest','tshirt','apron','medal','pretzel','flag','quill','mic','mug','forest','matterhorn','board','castle','aurora'];
  v_unlocked text[];
BEGIN
  IF NOT public.has_role(auth.uid(), 'student') THEN
    RAISE EXCEPTION 'Réservé aux élèves.';
  END IF;
  v_unlocked := public.student_outfit_unlocks(auth.uid());
  v_mascot := _outfit ->> 'mascot';
  IF v_mascot IS NULL OR v_mascot NOT IN ('dackel','baer','fuchs','murmeltier','eule','wolf','eichhoernchen','bernhardiner','steinbock','igel') THEN
    v_mascot := 'dackel';
  END IF;
  v_clean := jsonb_build_object('mascot', v_mascot);
  FOREACH v_slot IN ARRAY v_slots LOOP
    v_item := _outfit ->> v_slot;
    IF v_item IS NOT NULL AND v_item = any(v_items) THEN
      IF NOT v_item = any(v_unlocked) THEN
        RAISE EXCEPTION 'Accessoire pas encore débloqué.';
      END IF;
      v_clean := v_clean || jsonb_build_object(v_slot, v_item);
    END IF;
  END LOOP;
  UPDATE public.profiles SET outfit = v_clean WHERE id = auth.uid();
END;
$function$;

REVOKE ALL ON FUNCTION public.save_my_outfit(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_my_outfit(jsonb) TO authenticated, service_role;
