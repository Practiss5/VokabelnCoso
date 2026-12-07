GRANT EXECUTE ON FUNCTION public.student_homework_group_done(uuid,uuid,timestamptz,timestamptz,uuid[],jsonb,numeric,boolean,timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.student_homework_done(uuid,uuid,timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.student_outfit_unlocks(uuid) TO service_role;