ALTER TABLE public.words ADD COLUMN IF NOT EXISTS audio_path text;
ALTER TABLE public.words ADD CONSTRAINT words_audio_path_format CHECK (audio_path IS NULL OR audio_path ~ '^[0-9a-f]{64}\.mp3$');

CREATE OR REPLACE FUNCTION public.clear_word_audio_on_change() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.german IS DISTINCT FROM OLD.german AND NEW.audio_path IS NOT DISTINCT FROM OLD.audio_path THEN
    NEW.audio_path := NULL;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER words_clear_audio BEFORE UPDATE ON public.words
FOR EACH ROW EXECUTE FUNCTION public.clear_word_audio_on_change();