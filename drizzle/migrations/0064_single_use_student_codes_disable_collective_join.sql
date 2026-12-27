CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _class uuid; _code_id uuid; _code text;
BEGIN
  INSERT INTO public.profiles (id, full_name, class_id)
  VALUES (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''), NULL);
  INSERT INTO public.user_roles (user_id, role) VALUES (new.id, 'student');
  _code := upper(trim(coalesce(new.raw_user_meta_data->>'student_code', '')));
  IF _code <> '' THEN
    IF _code !~ '^[A-Z0-9]{8}$' OR lower(coalesce(new.email,'')) <> 's-' || lower(_code) || '@eleve.vokabeln.local' THEN
      RAISE EXCEPTION 'Code élève invalide' USING ERRCODE = '42501';
    END IF;
    -- A single conditional UPDATE locks the code row. A concurrent claimant
    -- rechecks student_id after that lock and cannot overwrite the winner.
    UPDATE public.student_codes SET student_id = new.id
      WHERE code = _code AND NOT revoked AND student_id IS NULL
      RETURNING id, class_id INTO _code_id, _class;
    IF _code_id IS NULL THEN
      RAISE EXCEPTION 'Code élève indisponible' USING ERRCODE = '42501';
    END IF;
    UPDATE public.profiles SET class_id = _class WHERE id = new.id;
  END IF;
  -- Never grant membership from class_code metadata (collective invitations retired).
  IF _code_id IS NULL AND lower(coalesce(new.email,'')) LIKE 't-%@prof.vokabeln.local' THEN
    INSERT INTO public.teacher_requests (user_id) VALUES (new.id) ON CONFLICT DO NOTHING;
  END IF;
  RETURN new;
END $$;
CREATE OR REPLACE FUNCTION public.join_class(_code text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'Utilisez votre code personnel de 8 caractères sur la page de connexion.' USING ERRCODE = '42501';
END $$;
COMMENT ON FUNCTION public.join_class(text) IS 'DEPRECATED: collective class invitations disabled; membership assigned only by single-use personal student codes. Existing memberships retained.';

-- Exercise the installed trigger body against isolated tables, never auth.users.
DO $test$
DECLARE def text; winner uuid := gen_random_uuid(); loser uuid := gen_random_uuid(); legacy uuid := gen_random_uuid(); cid uuid := gen_random_uuid(); before_count integer;
BEGIN
  CREATE TEMP TABLE signup_test_profiles (id uuid PRIMARY KEY, full_name text, class_id uuid) ON COMMIT DROP;
  CREATE TEMP TABLE signup_test_roles (user_id uuid, role text) ON COMMIT DROP;
  CREATE TEMP TABLE signup_test_codes (id uuid DEFAULT gen_random_uuid(), code text UNIQUE, class_id uuid, revoked boolean DEFAULT false, student_id uuid REFERENCES signup_test_profiles(id)) ON COMMIT DROP;
  CREATE TEMP TABLE signup_test_requests (user_id uuid UNIQUE) ON COMMIT DROP;
  CREATE TEMP TABLE signup_test_users (id uuid, email text, raw_user_meta_data jsonb) ON COMMIT DROP;
  def := pg_get_functiondef('public.handle_new_user()'::regprocedure);
  def := replace(def, 'public.handle_new_user()', 'pg_temp.signup_test_trigger()');
  def := replace(def, 'public.profiles', 'pg_temp.signup_test_profiles');
  def := replace(def, 'public.user_roles', 'pg_temp.signup_test_roles');
  def := replace(def, 'public.student_codes', 'pg_temp.signup_test_codes');
  def := replace(def, 'public.teacher_requests', 'pg_temp.signup_test_requests');
  EXECUTE def;
  CREATE TRIGGER signup_test AFTER INSERT ON signup_test_users FOR EACH ROW EXECUTE FUNCTION pg_temp.signup_test_trigger();
  INSERT INTO signup_test_codes(code,class_id) VALUES ('TEST0001',cid),('TEST0002',cid);
  INSERT INTO signup_test_users VALUES (winner,'s-test0001@eleve.vokabeln.local','{"student_code":"TEST0001"}');
  IF NOT EXISTS(SELECT 1 FROM signup_test_profiles WHERE id=winner AND class_id=cid) THEN RAISE EXCEPTION 'Personal code did not grant class'; END IF;
  BEGIN
    INSERT INTO signup_test_users VALUES (loser,'s-test0001@eleve.vokabeln.local','{"student_code":"TEST0001"}');
    RAISE EXCEPTION 'Second redemption succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF EXISTS(SELECT 1 FROM signup_test_profiles WHERE id=loser) OR NOT EXISTS(SELECT 1 FROM signup_test_codes WHERE code='TEST0001' AND student_id=winner) THEN RAISE EXCEPTION 'Winner or rollback changed'; END IF;
  UPDATE signup_test_codes SET revoked=true WHERE code='TEST0002';
  BEGIN
    INSERT INTO signup_test_users VALUES (loser,'s-test0002@eleve.vokabeln.local','{"student_code":"TEST0002"}');
    RAISE EXCEPTION 'Revoked code accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO signup_test_users VALUES (loser,'s-unknown1@eleve.vokabeln.local','{"student_code":"UNKNOWN1"}');
    RAISE EXCEPTION 'Unknown code accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO signup_test_users VALUES (legacy,'legacy@example.invalid','{"class_code":"COLLECTIVE"}');
  IF EXISTS(SELECT 1 FROM signup_test_profiles WHERE id=legacy AND class_id IS NOT NULL) THEN RAISE EXCEPTION 'Collective metadata accepted'; END IF;
  BEGIN
    PERFORM public.join_class('COLLECTIVE');
    RAISE EXCEPTION 'Collective joining accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO signup_test_users VALUES (gen_random_uuid(),'t-test@prof.vokabeln.local','{}');
  IF (SELECT count(*) FROM signup_test_requests) <> 1 THEN RAISE EXCEPTION 'Teacher request changed'; END IF;
END $test$;