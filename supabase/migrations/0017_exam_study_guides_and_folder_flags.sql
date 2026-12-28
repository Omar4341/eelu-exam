-- 0017: Exam-scoped Interactive Study Guides + Exam-Folder Flag on Folders
-- 1) Marks dedicated folders as "مجلد امتحانات مميز" (is_exam_folder) so exam creation pickers stay clean.
-- 2) Moves interactive Study Guides / Definitions ("ملخص وتعريفات الامتحان / وضع البصمجة") onto Exams (exam_id)
--    with zero R2 storage overhead, academic-year RLS isolation, and verified-admin (MFA aal2) writes.

ALTER TABLE public.folders
  ADD COLUMN IF NOT EXISTS is_exam_folder boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.exam_study_guides (
  exam_id uuid PRIMARY KEY REFERENCES public.exams(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'ملخص وتعريفات الامتحان',
  subtitle text NOT NULL DEFAULT '',
  overview text NOT NULL DEFAULT '',
  definitions jsonb NOT NULL DEFAULT '[]'::jsonb,
  key_points jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_published boolean NOT NULL DEFAULT true,
  allow_guest boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT exam_study_guides_title_len CHECK (char_length(trim(title)) BETWEEN 1 AND 200),
  CONSTRAINT exam_study_guides_definitions_array CHECK (jsonb_typeof(definitions) = 'array'),
  CONSTRAINT exam_study_guides_key_points_array CHECK (jsonb_typeof(key_points) = 'array')
);

ALTER TABLE public.exam_study_guides ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.exam_study_guides TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.exam_study_guides TO authenticated;

DROP POLICY IF EXISTS "exam_study_guides_select" ON public.exam_study_guides;
DROP POLICY IF EXISTS "exam_study_guides_guest_select" ON public.exam_study_guides;
DROP POLICY IF EXISTS "exam_study_guides_admin_write" ON public.exam_study_guides;

CREATE POLICY "exam_study_guides_select" ON public.exam_study_guides
  FOR SELECT TO authenticated
  USING (
    public.is_verified_admin()
    OR (
      is_published = true
      AND EXISTS (
        SELECT 1
        FROM public.exams e
        JOIN public.folders f ON f.id = e.folder_id
        JOIN public.profiles p ON p.academic_year_id = f.academic_year_id
        WHERE e.id = exam_id
          AND e.is_published = true
          AND NOT f.is_archived
          AND p.user_id = (SELECT auth.uid())
      )
    )
  );

CREATE POLICY "exam_study_guides_guest_select" ON public.exam_study_guides
  FOR SELECT TO anon
  USING (
    is_published = true
    AND allow_guest = true
    AND EXISTS (
      SELECT 1
      FROM public.exams e
      JOIN public.folders f ON f.id = e.folder_id
      WHERE e.id = exam_id
        AND e.is_published = true
        AND e.allow_guest = true
        AND NOT f.is_archived
        AND f.allow_guest = true
    )
  );

CREATE POLICY "exam_study_guides_admin_write" ON public.exam_study_guides
  FOR ALL TO authenticated
  USING (public.is_verified_admin())
  WITH CHECK (public.is_verified_admin());
