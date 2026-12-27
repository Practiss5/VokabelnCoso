-- Regression test: execute in an isolated transaction using the migration tool.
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