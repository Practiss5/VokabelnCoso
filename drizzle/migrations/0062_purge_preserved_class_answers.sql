DO $migration$
DECLARE d text;n text;
BEGIN
 d:=pg_get_functiondef('public.purge_class_data(uuid)'::regprocedure);
 n:=replace(d,'  delete from public.reviews where student_id in (select id from public.profiles where class_id = _class);','  delete from public.deleted_word_reviews where student_id in (select id from public.profiles where class_id = _class);
  delete from public.reviews where student_id in (select id from public.profiles where class_id = _class);');
 IF n=d THEN RAISE EXCEPTION 'Class purge review statement not found'; END IF;
 EXECUTE n;
END $migration$;