DROP POLICY IF EXISTS "teacher manages class codes" ON public.student_codes;
CREATE POLICY "teacher manages class codes" ON public.student_codes FOR ALL TO authenticated
USING ((select public.has_role((select auth.uid()), 'teacher')) AND EXISTS (SELECT 1 FROM public.classes c WHERE c.id = student_codes.class_id AND c.teacher_id = (select auth.uid())))
WITH CHECK ((select public.has_role((select auth.uid()), 'teacher')) AND EXISTS (SELECT 1 FROM public.classes c WHERE c.id = student_codes.class_id AND c.teacher_id = (select auth.uid())));

DROP POLICY IF EXISTS "teacher reads quiz answers" ON public.quiz_answers;
CREATE POLICY "teacher reads quiz answers" ON public.quiz_answers FOR SELECT TO authenticated
USING ((select public.has_role((select auth.uid()), 'teacher')) AND EXISTS (SELECT 1 FROM public.quiz_sessions s WHERE s.id = quiz_answers.session_id AND s.teacher_id = (select auth.uid())));

CREATE OR REPLACE FUNCTION public.save_my_outfit(_outfit jsonb)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare
  v_mascot text; v_clean jsonb; v_slot text; v_item text;
  v_slots text[] := array['hat','eyes','neck','hand','bg'];
  v_items text[] := array['cap','tyrol','bonnet','dj','crown','aviator','sport','monocle','scarf','bow','vest','tshirt','apron','medal','pretzel','flag','quill','mic','mug','forest','matterhorn','board','castle','aurora'];
  v_reviews bigint; v_lists bigint;
begin
  if not public.has_role(auth.uid(), 'student') then raise exception 'Réservé aux élèves.'; end if;
  select count(*) into v_reviews from public.reviews where student_id = auth.uid();
  select count(distinct w.list_id) into v_lists from public.reviews r join public.words w on w.id = r.word_id where r.student_id = auth.uid();
  v_mascot := _outfit ->> 'mascot';
  if v_mascot is null or v_mascot not in ('dackel','baer','fuchs','murmeltier','eule','wolf','eichhoernchen','bernhardiner','steinbock','igel') then v_mascot := 'dackel'; end if;
  v_clean := jsonb_build_object('mascot', v_mascot);
  foreach v_slot in array v_slots loop
    v_item := _outfit ->> v_slot;
    if v_item is not null and v_item = any(v_items) then
      if (v_item = 'tyrol' and v_reviews < 100) or (v_item = 'pretzel' and v_reviews < 200)
         or (v_item = 'sport' and v_reviews < 500) or (v_item = 'medal' and v_reviews < 1000)
         or (v_item = 'matterhorn' and v_reviews < 1500) or (v_item = 'board' and v_lists < 5) then
        raise exception 'Accessoire pas encore débloqué.';
      end if;
      v_clean := v_clean || jsonb_build_object(v_slot, v_item);
    end if;
  end loop;
  update public.profiles set outfit = v_clean where id = auth.uid();
end $function$;