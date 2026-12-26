-- 0015: Optional custom cover thumbnail for educational folder resources (PDF / Video / Image / Link)
ALTER TABLE public.folder_resources
  ADD COLUMN IF NOT EXISTS thumbnail_url text;
