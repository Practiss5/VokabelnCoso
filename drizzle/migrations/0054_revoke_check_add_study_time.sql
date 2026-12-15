CREATE OR REPLACE FUNCTION public.add_study_time(_kind text, _ref uuid, _seconds integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _class uuid; _list uuid; _last timestamptz; _allowed integer;
BEGIN
  IF auth.uid() IS NULL OR _seconds IS NULL OR _seconds <= 0 THEN RETURN; END IF;
  _class := public.my_class_id();
  IF _class IS NULL THEN RETURN; END IF;
  IF _kind = 'list' THEN
    IF public.student_can_access_list(_ref) THEN _list := _ref; END IF;
  ELSIF _kind = 'duel' THEN
    SELECT d.list_id INTO _list
      FROM public.duels d
      JOIN public.duel_players p ON p.duel_id = d.id AND p.student_id = auth.uid()
     WHERE d.id = _ref AND d.class_id = _class;
  ELSIF _kind = 'quiz' THEN
    SELECT q.list_id INTO _list
      FROM public.quiz_sessions q
     WHERE q.id = _ref AND q.class_id = _class;
  END IF;
  IF _list IS NULL THEN RETURN; END IF;
  SELECT updated_at INTO _last FROM public.study_time WHERE list_id = _list AND student_id = auth.uid() FOR UPDATE;
  IF _last IS NULL THEN
    INSERT INTO public.study_time VALUES (auth.uid(), _list, LEAST(_seconds, 120), now()) ON CONFLICT DO NOTHING;
    RETURN;
  END IF;
  _allowed := LEAST(_seconds, 120, GREATEST(0, floor(extract(epoch FROM now() - _last))::int + 2));
  IF _allowed <= 0 THEN RETURN; END IF;
  UPDATE public.study_time SET seconds = seconds + _allowed, updated_at = now() WHERE list_id = _list AND student_id = auth.uid();
END $function$;