DO $mig$
DECLARE
  d text;
  n text;
  needle text := 'FROM public.reviews r WHERE r.student_id = _student' || chr(10);
BEGIN
  d := pg_get_functiondef('public.student_outfit_unlocks(uuid)'::regprocedure);
  IF (length(d) - length(replace(d, needle, ''))) / length(needle) <> 2 THEN
    RAISE EXCEPTION 'student_outfit_unlocks: expected 2 occurrences';
  END IF;
  n := replace(d, needle, 'FROM public.reviews r WHERE r.student_id = _student AND r.mode <> ''flashcard''' || chr(10));
  EXECUTE n;

  d := pg_get_functiondef('public.save_my_outfit(jsonb)'::regprocedure);
  n := replace(d, 'IF NOT v_item = any(v_unlocked) THEN',
    'IF NOT v_item = any(v_unlocked) AND v_item IS DISTINCT FROM (SELECT p.outfit ->> v_slot FROM public.profiles p WHERE p.id = auth.uid()) THEN');
  IF n = d THEN RAISE EXCEPTION 'save_my_outfit: pattern not found'; END IF;
  EXECUTE n;
END
$mig$;