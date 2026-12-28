import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProtectedImage } from '../src/components/ProtectedImage';
import {
  safeGoogleDriveThumbnailUrl,
  safeVideoEmbedUrl,
  safeVideoThumbnailUrl,
  safeYouTubeThumbnailUrl,
} from '../src/lib/safeUrl';
import { ExamSessionPage } from '../src/pages/ExamSessionPage';
import { ResultsPage } from '../src/pages/ResultsPage';

// Render the real pages against controlled hook states. No browser, Supabase or storage involved.
const fixture = vi.hoisted(() => {
  const question = { id: 'q1', examId: 'exam', prompt: 'أكمل الجملة', questionType: 'fill_blank', rawPoints: 3, sortOrder: 1 };
  const exam = { id: 'exam', title: 'تدريب', allowInstantCheck: true, totalPoints: 10 };
  const attempt = { id: 'att', userId: 'guest', status: 'in_progress', examId: 'exam',
    questionOrder: [question.id], score: 9, maxScore: 10, answers: {}, practiceSummaryOnly: false };
  const workspace = {
    exam, questions: [question], activeAttempt: attempt, currentIndex: 0, localAnswers: {},
    instantCheck: true, pendingLocks: new Set<string>(), lockErrors: {}, syncState: 'pending',
    remainingSeconds: null, lastSavedTime: '', confirmSubmitOpen: false, isSubmitting: false, submitError: '',
  };
  const app = { currentUser: null as { userId: string; fullName: string } | null,
    isGuest: true, attempts: [attempt], exams: [exam], folders: [], getQuestionsForExam: () => [question],
    authLoading: false, catalogLoading: false, getReviewKeyForAttempt: () => null };
  return { app, attempt, workspace };
});
vi.mock('../src/context/AppContext', () => ({ useApp: () => fixture.app }));
vi.mock('../src/pages/useExamSession', () => ({ useExamSession: () => fixture.workspace }));
vi.mock('../src/lib/supabase', () => ({ isSupabaseConfigured: false, supabase: null }));

function renderPage(result = false) {
  const page = result ? ResultsPage : ExamSessionPage;
  return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [result ? '/results/att' : '/exam/exam'] },
    createElement(Routes, null, createElement(Route, {
      path: result ? '/results/:attemptId' : '/exam/:examId', element: createElement(page),
    }))));
}

beforeEach(() => {
  Object.assign(fixture.app, { currentUser: null, isGuest: true, catalogLoading: false });
  Object.assign(fixture.attempt, { userId: 'guest', status: 'in_progress', practiceSummaryOnly: false });
  Object.assign(fixture.workspace, { instantCheck: true, syncState: 'pending', confirmSubmitOpen: false, submitError: '' });
});

describe('Exam and result screen states', () => {
  it('embeds approved images and offers external study images as explicit links', () => {
    const render = (src: string) => renderToStaticMarkup(createElement(ProtectedImage, { src, alt: 'صورة السؤال' }));
    expect(render('/team/example.jpg')).toContain('<img');
    expect(render('https://lh3.googleusercontent.com/avatar')).toContain('<img');
    expect(render('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg')).toContain('<img');
    expect(safeYouTubeThumbnailUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'
    );
    expect(safeYouTubeThumbnailUrl('https://youtu.be/dQw4w9WgXcQ')).toBe(
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'
    );
    expect(safeYouTubeThumbnailUrl('https://evil.example/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(
      safeGoogleDriveThumbnailUrl('https://drive.google.com/file/d/16Z7FWwqIqZXTYbhiCMZw2h8DT7_uJdr1/view')
    ).toBe('https://lh3.googleusercontent.com/d/16Z7FWwqIqZXTYbhiCMZw2h8DT7_uJdr1=w480-rw');
    expect(
      safeVideoThumbnailUrl('https://drive.google.com/file/d/16Z7FWwqIqZXTYbhiCMZw2h8DT7_uJdr1/view')
    ).toBe('https://lh3.googleusercontent.com/d/16Z7FWwqIqZXTYbhiCMZw2h8DT7_uJdr1=w480-rw');
    expect(
      safeVideoEmbedUrl('https://drive.google.com/file/d/16Z7FWwqIqZXTYbhiCMZw2h8DT7_uJdr1/view?usp=sharing')
    ).toBe('https://drive.google.com/file/d/16Z7FWwqIqZXTYbhiCMZw2h8DT7_uJdr1/preview');
    expect(
      safeVideoEmbedUrl('https://drive.google.com/file/u/0/d/16Z7FWwqIqZXTYbhiCMZw2h8DT7_uJdr1/view?usp=drive_link')
    ).toBe('https://drive.google.com/file/d/16Z7FWwqIqZXTYbhiCMZw2h8DT7_uJdr1/preview');
    expect(
      safeVideoEmbedUrl('https://drive.google.com/u/1/file/d/16Z7FWwqIqZXTYbhiCMZw2h8DT7_uJdr1/view')
    ).toBe('https://drive.google.com/file/d/16Z7FWwqIqZXTYbhiCMZw2h8DT7_uJdr1/preview');
    expect(
      safeVideoEmbedUrl('https://drive.google.com/open?id=16Z7FWwqIqZXTYbhiCMZw2h8DT7_uJdr1')
    ).toBe('https://drive.google.com/file/d/16Z7FWwqIqZXTYbhiCMZw2h8DT7_uJdr1/preview');
    expect(safeVideoEmbedUrl('https://www.youtube.com/live/dQw4w9WgXcQ')).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
    );
    expect(safeVideoEmbedUrl('https://evil.example/video.mp4')).toBeNull();
    expect(safeGoogleDriveThumbnailUrl('https://evil.example/file/d/16Z7FWwqIqZXTYbhiCMZw2h8DT7_uJdr1/view')).toBeNull();
    const external = render('https://cdn.example.com/study.jpg');
    expect(external).not.toContain('<img');
    expect(external).toContain('href="https://cdn.example.com/study.jpg"');
    expect(external).toContain('rel="noopener noreferrer"');
    expect(render('/api/files/11111111-1111-4111-8111-111111111111')).toBe('');
  });

  it('waits for the catalog and never offers persistent storage for a guest', () => {
    fixture.app.catalogLoading = true;
    expect(renderPage()).toContain('تحميل الاختبار');
    fixture.app.catalogLoading = false;
    const html = renderPage();
    expect(html).toContain('تدريب مؤقت');
    expect(html).not.toContain('حفظ التقدم');
    expect(html).toContain('تأكيد الإجابة والتحقق الفوري');
    fixture.workspace.instantCheck = false;
    expect(renderPage()).not.toContain('تأكيد الإجابة والتحقق الفوري');
  });

  it('marks a guest selection correct from the boolean verdict without showing an answer key', () => {
    const { workspace, attempt } = fixture;
    const original = workspace.questions;
    const payload = { type: 'single_choice', optionId: 'a' };
    const question = { ...original[0], questionType: 'single_choice', options: [{ id: 'a', text: 'اختيار' }] };
    workspace.questions = [question];
    workspace.localAnswers = { q1: { payload } };
    attempt.answers = { q1: { payload, locked: true, instantFeedback: { isCorrect: true } } };
    try {
      const html = renderPage();
      expect(html).toContain('إجابة صحيحة! أحسنت');
      expect(html).toContain('border-emerald-500 bg-emerald-50');
      expect(html).not.toContain('الإجابة الصحيحة:');
      expect(html).not.toContain('border-rose-400 bg-rose-50');
    } finally {
      workspace.questions = original;
      workspace.localAnswers = {};
      attempt.answers = {};
    }
  });

  it('shows unconfirmed save and retry messages without a false success', () => {
    fixture.app.isGuest = false;
    fixture.app.currentUser = { userId: 'student', fullName: 'الطالب' };
    fixture.attempt.userId = 'student';
    Object.assign(fixture.workspace, { syncState: 'error', confirmSubmitOpen: true, submitError: 'تعذر تأكيد التسليم' });
    const html = renderPage();
    expect(html).toContain('لم يتأكد الحفظ');
    expect(html).toContain('تعذر تأكيد التسليم');
    expect(html).toContain('إعادة محاولة التسليم');
    expect(html).not.toContain('تم الحفظ');
  });

  it('displays the guest total without per-question reviews in summary mode', () => {
    fixture.attempt.status = 'graded';
    fixture.attempt.practiceSummaryOnly = true;
    const html = renderPage(true);
    expect(html).toContain('9 من 10');
    expect(html).not.toContain('مراجعة الأسئلة');
    expect(html).not.toContain('أكمل الجملة');
  });

  it('does not display a result for a different student or an open attempt', () => {
    expect(renderPage(true)).toContain('المحاولة غير موجودة');
    fixture.attempt.status = 'graded';
    fixture.attempt.userId = 'different';
    expect(renderPage(true)).toContain('المحاولة غير موجودة');
  });
});
