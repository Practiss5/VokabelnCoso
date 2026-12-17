CREATE INDEX IF NOT EXISTS words_audio_path_idx ON public.words (audio_path) WHERE audio_path IS NOT NULL;

DROP POLICY IF EXISTS "Signed-in users listen to word audio" ON storage.objects;

CREATE POLICY "Listeners of an accessible word read its audio" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'word-audio'
    AND (SELECT auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.words w
      WHERE w.audio_path = storage.objects.name
        AND (public.owns_list(w.list_id) OR public.student_can_access_list(w.list_id))
    )
  );