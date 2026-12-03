ALTER TABLE public.student_codes ADD COLUMN pin_reset boolean NOT NULL DEFAULT false;

ALTER TABLE public.quiz_sessions ALTER COLUMN pin SET DEFAULT lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');

DROP POLICY IF EXISTS "own tetris insert" ON public.tetris_games;
REVOKE INSERT ON public.tetris_games FROM authenticated;

CREATE OR REPLACE FUNCTION public.generate_student_codes(_class uuid, _count integer)
 RETURNS SETOF student_codes LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare _i int; _code text; _b int; _alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
  if not public.has_role(auth.uid(), 'teacher') then
    raise exception 'Réservé aux enseignants';
  end if;
  if not exists (select 1 from public.classes where id = _class and teacher_id = auth.uid()) then
    raise exception 'Réservé à l''enseignant de la classe';
  end if;
  if _count < 1 or _count > 60 then raise exception 'Nombre invalide (1 à 60)'; end if;
  for _i in 1.._count loop
    loop
      _code := '';
      while length(_code) < 8 loop
        _b := get_byte(extensions.gen_random_bytes(1), 0);
        if _b < 248 then _code := _code || substr(_alphabet, (_b % 31) + 1, 1); end if;
      end loop;
      exit when not exists (select 1 from public.student_codes where code = _code);
    end loop;
    insert into public.student_codes (code, class_id) values (_code, _class);
  end loop;
  return query select * from public.student_codes where class_id = _class order by created_at desc limit _count;
end $function$;