<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->
- Spaced repetition is tracked per skill via authenticated submitAnswer and service-only record_verified_answer; objective correctness is computed with shared answer helpers on the server and word_progress is derived. Flashcards remain explicit self-assessment pending approval to change that exercise. Why: browser correctness flags must not decide objective progress.
- Homework completion and continuation share homeworkStatus/buildHomeworkPractice over paginated reviews between assignment and deadline: each required exercise needs full 1x/2x coverage plus its success threshold; mixed QCM checks both directions. NULL requirements retain legacy 80%/60% thresholds. Why: student, teacher and parent reports must agree without extra result writes. Streak uses computeStreak with DAILY_GOAL.
- Teacher list folders: list_folders (teacher-owned, RLS) + nullable vocab_lists.folder_id (ON DELETE SET NULL); sharing = copy_folder(share_code) deep copy to the caller. Why: deleting a folder never deletes lists; colleagues edit their own copy.
- Written answers (typing & cloze) are validated by `isWrittenCorrect`: spaces never matter (extra/doubled/missing) and dead keys ¨ / " count as ä/ö/ü via `normalizeAnswer`; the article is still required. Speaking keeps `isAnswerCorrect` (spaces matter, punctuation stripped). Why: mobile keyboards add stray spaces; dead-key layouts type trémas as ¨ or ".
- Match game scores are derived by play_match_turn from owner-bound, locked match_sessions created by start_match_session; legacy record_match is disabled. Pairs feed streak/daily count but not homework or skill_progress. Why: students must not submit their own totals or replay completed pairs.
- Passwordless code login: students sign in with an 8-char code from public.student_codes + a 6-digit PIN, teachers with a username; both map to synthetic emails (s-<code>@eleve.vokabeln.local, t-<user>@prof.vokabeln.local, see src/lib/student-code.ts) with auto-confirm email enabled and HIBP off. Codes: generate_student_codes, handle_new_user, anon check_student_code; annual reset = purge_class_data. Why: no personal data; never require real emails.
- Student PIN login goes through the studentLogin server function (src/lib/student-login.functions.ts), which enforces lockouts from student_login_attempts (service-role only) via src/lib/login-lock.ts before returning a session. Why: brute-force protection must be server-side.
- Homework time: silent client timer (src/lib/study-time.ts, pauses when tab hidden or 60 s idle) adds seconds via add_homework_time RPC (≤120 s per call, own class only) into homework_time; only the homework's teacher can read it, students never see it. Why: teacher-only effort metric without trusting large client values.
- Answers use sendAnswer and upgradeAnswerPayload: preserve legacy formats, retry temporary errors, report set-aside replays as unsaved; do not queue new definitive refusals. Why: updates and Wi-Fi drops must not lose answers.
- Pass homework IDs directly to record_verified_answer; its existing owner/list/selection checks and atomic insert decide tagging, never a subsequent reviews update. Why: concurrent or late answers must not attach to another review, and out-of-selection answers must remain saved.
- StudentCoach and StudentDuels share myDuelsQuery and parent-controlled duel selection. Why: the top alert opens the actual duel and refreshes from the same pending state.
- Student training list selection uses class assignments and scopes the session query/pool to the selected list; homework links retain their explicit list. Why: training must not mix vocabulary from other lists or override assigned homework.

- Answers given from a clicked homework carry reviews.homework_id (validated and tagged by submitAnswer); tagged answers count only for that homework, even after its deadline (shown as late), untagged answers keep the created→due window. homeworks.coverage_rule=false keeps older homeworks on threshold-only completion (new ones default true). Homework word_ids are always frozen at creation (client + BEFORE INSERT trigger) so later list edits never change a homework. Why: each homework is independent and can be finished late.
- Duels: duels/duel_players have no direct table access; start_duel/duel_question/answer_duel/my_duels security-definer RPCs pick a random classmate, check answers and time server-side, and hide the opponent score until both finish. Duel answers are not written to reviews. Why: students must not forge duel scores, and duels must not affect homework.
- Quiz in class (quiz_sessions/quiz_answers): teacher drives state via RLS, students read via quiz_for_me RPC (answers hidden until reveal) and answer via answerQuiz server fn (server-checked, timed). Why: no forged scores.
- Avatar artwork uses shared MascotArt vector coordinates for body and accessory anchors; preserve stored outfit IDs. Why: avatars stay aligned everywhere; account data unchanged.
- Active student exercises share ExerciseViewport (visualViewport-sized). Why: mobile keyboards must not hide validation.
- Teacher activation: manager-only RPCs + service-managed teacher_managers; activate_teacher takes teacher usernames with a pending request, never e-mails or student accounts. Why: auto-confirmed e-mails, browser state and metadata prove nothing.
- Mixed QCM direction counters come from homeworkStatus (display only). Why: show partial work without changing completion.
- PIN reset: unknown password + hashed one-time code (student_pin_resets) that chooseNewStudentPin requires; teachers update only label/revoked on student_codes. Why: no teacher PIN, no takeover via code alone.
- No browser-stored Tetris scores (unverifiable).
- Teacher sign-ups get a pending teacher_requests row; only managers approve via decide_teacher_request. Why: no self-granted teacher access.
- Individual homework shares class/recipient helpers (NULL=all, []=none), hides targeting, resets cross-class copies. Why: reports agree.

- Preserve deleted-word answers privately; check frozen completion before surviving words; clear on purge. Why: keep validations.

- Teacher access (policies, owns_list, is_teacher_of_student) needs has_role teacher; answer text columns are never granted, select named columns. Why: revoked teachers lose access.
