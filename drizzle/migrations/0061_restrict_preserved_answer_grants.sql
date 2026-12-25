REVOKE ALL ON public.deleted_word_reviews FROM anon, authenticated;
GRANT SELECT ON public.deleted_word_reviews TO authenticated;
GRANT ALL ON public.deleted_word_reviews TO service_role;