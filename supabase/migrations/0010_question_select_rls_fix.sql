-- An authenticated student can load active questions assigned to their own attempts.
-- Verified admins and the separate guest policy keep their existing behavior.
alter policy "questions_select" on public.questions
  to authenticated
  using (
    public.is_verified_admin()
    or (
      archived_at is null
      and exists (
        select 1 from public.attempts a
        where a.exam_id = questions.exam_id
          and a.user_id = auth.uid()
          and questions.id = any(a.question_order)
      )
    )
  );
