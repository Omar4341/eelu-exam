-- 0016: Interactive Chapter Study Guides & Definitions ("ملخص الشابتر والتعريفات / وضع البصمجة")
-- Pure Postgres JSONB storage (zero R2/PDF overhead), full academic-year RLS isolation,
-- optional guest access matching folder policy, and strict verified-admin (MFA aal2) writes.

CREATE TABLE IF NOT EXISTS public.folder_study_guides (
  folder_id uuid PRIMARY KEY REFERENCES public.folders(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'ملخص الشابتر والتعريفات',
  subtitle text NOT NULL DEFAULT '',
  overview text NOT NULL DEFAULT '',
  definitions jsonb NOT NULL DEFAULT '[]'::jsonb,
  key_points jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_published boolean NOT NULL DEFAULT true,
  allow_guest boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT folder_study_guides_title_len CHECK (char_length(trim(title)) BETWEEN 1 AND 200),
  CONSTRAINT folder_study_guides_definitions_array CHECK (jsonb_typeof(definitions) = 'array'),
  CONSTRAINT folder_study_guides_key_points_array CHECK (jsonb_typeof(key_points) = 'array')
);

ALTER TABLE public.folder_study_guides ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.folder_study_guides TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.folder_study_guides TO authenticated;

DROP POLICY IF EXISTS "folder_study_guides_select" ON public.folder_study_guides;
DROP POLICY IF EXISTS "folder_study_guides_guest_select" ON public.folder_study_guides;
DROP POLICY IF EXISTS "folder_study_guides_admin_write" ON public.folder_study_guides;

CREATE POLICY "folder_study_guides_select" ON public.folder_study_guides
  FOR SELECT TO authenticated
  USING (
    public.is_verified_admin()
    OR (
      is_published = true
      AND EXISTS (
        SELECT 1
        FROM public.folders f
        JOIN public.profiles p ON p.academic_year_id = f.academic_year_id
        WHERE f.id = folder_id
          AND p.user_id = (SELECT auth.uid())
          AND NOT f.is_archived
      )
    )
  );

CREATE POLICY "folder_study_guides_guest_select" ON public.folder_study_guides
  FOR SELECT TO anon
  USING (
    is_published = true
    AND allow_guest = true
    AND EXISTS (
      SELECT 1
      FROM public.folders f
      WHERE f.id = folder_id
        AND NOT f.is_archived
        AND f.allow_guest = true
    )
  );

CREATE POLICY "folder_study_guides_admin_write" ON public.folder_study_guides
  FOR ALL TO authenticated
  USING (public.is_verified_admin())
  WITH CHECK (public.is_verified_admin());
