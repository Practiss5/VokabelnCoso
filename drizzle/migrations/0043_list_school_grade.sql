ALTER TABLE public.vocab_lists ADD COLUMN school_grade text;
ALTER TABLE public.vocab_lists ADD CONSTRAINT vocab_lists_school_grade_check CHECK (school_grade IS NULL OR school_grade IN ('9H', '10H', '11H'));
COMMENT ON COLUMN public.vocab_lists.school_grade IS 'School degree for the shared school library; independent from CEFR level. NULL means not classified.';