import React, { useMemo } from 'react';
import { MathBlock, RichMathText, getTextDirection, splitPromptOriginBadge } from './MathBlock';
import { ProtectedImage } from './ProtectedImage';
import { tokenizeSql } from '../lib/sqlAssistant';
import type {
  Exam,
  Folder,
  QuestionKey,
  QuestionType,
  StudentQuestion,
  UnitQuickReview,
} from '../types/domain';

export interface ExamPdfSheetProps {
  exam: Exam;
  folder?: Folder;
  questions: StudentQuestion[];
  keys?: Record<string, QuestionKey>;
  unitReviews?: UnitQuickReview[];
  includeAnswers: boolean;
  includeExplanations?: boolean;
  includeUnitReviews?: boolean;
  pageBreakPerChapter?: boolean;
  /** When true, renders visible A4 preview sheets on screen AND prints cleanly without duplication. */
  preview?: boolean;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const ARABIC_CHOICE_LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي'];

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  single_choice: 'اختيار من متعدد',
  multiple_choice: 'اختيارات متعددة',
  true_false: 'صح أو خطأ',
  fill_blank: 'أكمل الفراغ',
  matching: 'توصيل',
  essay: 'مقالي',
  coding: 'كودينج SQL — بدون درجات',
};

function isPureLatin(text: string): boolean {
  const ar = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const en = (text.match(/[A-Za-z]/g) ?? []).length;
  return en > 0 && ar === 0;
}

function renderSqlHighlighted(code: string): React.ReactNode {
  return tokenizeSql(code).map((tok, i) => {
    let cls = 'text-[#e2e8f0]';
    if (tok.kind === 'keyword') cls = 'font-bold text-[#7dd3fc]';
    else if (tok.kind === 'function') cls = 'font-semibold text-[#c4b5fd]';
    else if (tok.kind === 'type') cls = 'font-semibold text-[#5eead4]';
    else if (tok.kind === 'string') cls = 'text-[#fcd34d]';
    else if (tok.kind === 'number') cls = 'text-[#86efac]';
    else if (tok.kind === 'comment') cls = 'italic text-[#94a3b8]';
    return (
      <span key={i} className={cls}>
        {tok.text}
      </span>
    );
  });
}

interface ChapterGroup {
  unitTag: string;
  items: Array<{ question: StudentQuestion; globalNumber: number }>;
  review?: UnitQuickReview;
}

/**
 * Print-engineered A4 ETQAN Exam Booklet matching StudyGuidePdfSheet's editorial style
 * and the platform's in-exam experience (chapters, optional quick reviews, 2-column MCQ
 * grids, SSMS SQL coding boxes, and warm amber lecture explanations).
 */
export const ExamPdfSheet: React.FC<ExamPdfSheetProps> = ({
  exam,
  folder,
  questions,
  keys = {},
  unitReviews = [],
  includeAnswers,
  includeExplanations = true,
  includeUnitReviews = true,
  pageBreakPerChapter = false,
  preview = false,
}) => {
  const unitReviewMap = useMemo(() => {
    const map = new Map<string, UnitQuickReview>();
    for (const r of unitReviews) {
      const k = r.unitTag.trim().toLowerCase();
      if (k) map.set(k, r);
    }
    return map;
  }, [unitReviews]);

  // Preserve exact exam order while grouping contiguous sections by unitTag
  const chapters = useMemo<ChapterGroup[]>(() => {
    const groups: ChapterGroup[] = [];
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const tag = q.unitTag?.trim() || 'أسئلة الامتحان';
      const last = groups[groups.length - 1];
      if (!last || last.unitTag !== tag) {
        groups.push({
          unitTag: tag,
          items: [{ question: q, globalNumber: i + 1 }],
          review: unitReviewMap.get(tag.toLowerCase()),
        });
      } else {
        last.items.push({ question: q, globalNumber: i + 1 });
      }
    }
    return groups;
  }, [questions, unitReviewMap]);

  const stats = useMemo(() => {
    let codingCount = 0;
    let gradedCount = 0;
    for (const q of questions) {
      if (q.questionType === 'coding') codingCount++;
      else gradedCount++;
    }
    return {
      total: questions.length,
      codingCount,
      gradedCount,
      chapterCount: chapters.length,
    };
  }, [questions, chapters.length]);

  const courseLabel = folder?.title
    ? `${folder.title} · منصة إتقان (ETQAN)`
    : 'منصة إتقان التعليمية — ETQAN';

  const modeBadgeText = includeAnswers
    ? 'نسخة محلولة بالإجابات النموذجية'
    : 'ورقة امتحان للتدريب (بدون إجابات)';

  const containerClass = preview
    ? 'etqan-pdf-sheet mx-auto w-full max-w-[210mm] overflow-x-hidden space-y-6 print:max-w-none print:overflow-visible print:space-y-0'
    : 'etqan-pdf-sheet hidden print:block';

  const sheetCardClass = preview
    ? 'min-w-0 overflow-hidden rounded-[22px] bg-white shadow-lg ring-1 ring-slate-200/80 print:overflow-visible print:rounded-none print:bg-transparent print:shadow-none print:ring-0'
    : '';

  return (
    <div dir="rtl" className={containerClass} aria-hidden={!preview}>
      {/* ================================================================= */}
      {/* COVER PAGE (MATCHING STUDY GUIDE EDITORIAL A4 COVER)              */}
      {/* ================================================================= */}
      <div className="etqan-pdf-cover-wrap">
      <section className={`etqan-pdf-cover relative overflow-hidden rounded-[22px] border border-dashed border-[#b6d4f2] bg-[#f8fbff] p-4 sm:p-7 print:p-7 ${preview ? 'shadow-lg print:shadow-none' : ''}`}>
        <div className="pointer-events-none absolute inset-2.5 rounded-[16px] border border-[#dceafa]" />
        <div className="pointer-events-none absolute -top-14 -left-14 h-44 w-44 rounded-full bg-[#0080FF]/10" />
        <div className="pointer-events-none absolute -right-14 -bottom-14 h-44 w-44 rounded-full bg-[#10B981]/10" />

        {/* Subtle geometric nodes SVG (Signature ETQAN PDF mark) */}
        <svg
          viewBox="0 0 120 80"
          className="pointer-events-none absolute bottom-10 left-8 h-16 w-24 opacity-30"
          fill="none"
          aria-hidden="true"
        >
          <path d="M18 58L42 18L92 32L70 68Z" stroke="#0080FF" strokeWidth="1.4" />
          <path d="M42 18L70 68" stroke="#0B3C7D" strokeWidth="1" strokeDasharray="3 3" />
          <circle cx="18" cy="58" r="3.5" fill="#0080FF" />
          <circle cx="42" cy="18" r="3.5" fill="#0B3C7D" />
          <circle cx="92" cy="32" r="3.5" fill="#0080FF" />
          <circle cx="70" cy="68" r="3.5" fill="#0B3C7D" />
        </svg>

        <div className="relative z-10 flex min-h-0 flex-col justify-between gap-5 py-2 sm:min-h-[246mm] sm:gap-0 sm:py-3 print:min-h-[246mm] print:py-3">
          {/* Top Brand Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d6e6f7] pb-3 text-[10pt] font-bold text-[#0B3C7D]">
            <span>{courseLabel}</span>
            <span
              className={`rounded-full px-3 py-0.5 text-[9pt] font-extrabold ${
                includeAnswers
                  ? 'bg-[#ecfdf5] text-[#047857] ring-1 ring-[#a7f3d0]'
                  : 'bg-[#eef6ff] text-[#0B3C7D] ring-1 ring-[#bfdbfe]'
              }`}
            >
              {modeBadgeText}
            </span>
          </div>

          {/* Center Hero Lockup */}
          <div className="my-auto space-y-5 py-5 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#0B3C7D] font-heading text-lg font-black text-white shadow-sm">
              إتقان
            </div>

            <div className="space-y-2">
              {folder?.title && (
                <p className="text-[10.5pt] font-bold text-[#475569]">{folder.title}</p>
              )}
              <h1 className="font-heading text-xl font-black leading-snug text-[#0B1F3A] sm:text-[22pt] print:text-[22pt]">
                {exam.title}
              </h1>
              {exam.description && (
                <p className="mx-auto max-w-xl text-[10pt] leading-relaxed font-semibold text-[#334155]">
                  <RichMathText text={exam.description} />
                </p>
              )}
            </div>

            <div className="mx-auto w-28 border-t-2 border-dashed border-[#f59e0b]" />

            {/* 3 Summary Stat Cards */}
            <div className="mx-auto grid max-w-lg grid-cols-3 gap-2 sm:gap-3.5 print:gap-3.5">
              <div className="rounded-2xl border border-[#d6e6f7] bg-white px-2 py-3 text-center sm:px-3 sm:py-3.5 print:px-3 print:py-3.5">
                <div className="font-mono text-lg font-black text-[#0B3C7D] sm:text-[17pt] print:text-[17pt]">
                  {stats.total}
                </div>
                <div className="mt-0.5 text-[11px] font-bold text-[#475569] sm:text-[9pt] print:text-[9pt]">
                  {stats.codingCount > 0 ? `سؤال (${stats.codingCount} كودينج)` : 'إجمالي الأسئلة'}
                </div>
              </div>
              <div className="rounded-2xl border border-[#d6e6f7] bg-white px-2 py-3 text-center sm:px-3 sm:py-3.5 print:px-3 print:py-3.5">
                <div className="font-mono text-lg font-black text-[#0080FF] sm:text-[17pt] print:text-[17pt]">
                  {exam.totalPoints > 0 ? exam.totalPoints : 'تدريب'}
                </div>
                <div className="mt-0.5 text-[11px] font-bold text-[#475569] sm:text-[9pt] print:text-[9pt]">
                  {exam.totalPoints > 0 ? 'الدرجة الكلية' : 'بدون درجات'}
                </div>
              </div>
              <div
                className={`rounded-2xl border px-2 py-3 text-center sm:px-3 sm:py-3.5 print:px-3 print:py-3.5 ${
                  includeAnswers
                    ? 'border-[#a7f3d0] bg-[#ecfdf5]'
                    : 'border-[#fed7aa] bg-[#fffaf5]'
                }`}
              >
                <div
                  className={`font-mono text-lg font-black sm:text-[17pt] print:text-[17pt] ${
                    includeAnswers ? 'text-[#047857]' : 'text-[#ea580c]'
                  }`}
                >
                  {includeAnswers ? '✓' : exam.durationMinutes ? `${exam.durationMinutes}د` : '∞'}
                </div>
                <div
                  className={`mt-0.5 text-[11px] font-bold sm:text-[9pt] print:text-[9pt] ${
                    includeAnswers ? 'text-[#065f46]' : 'text-[#9a3412]'
                  }`}
                >
                  {includeAnswers ? 'بالإجابات والشرح' : exam.durationMinutes ? 'مدة الامتحان' : 'وقت مفتوح'}
                </div>
              </div>
            </div>

            {/* Student Worksheet Strip (Unsolved Mode Only) */}
            {!includeAnswers && (
              <div className="mx-auto max-w-2xl rounded-2xl border border-[#d6e6f7] bg-white px-4 py-3 text-right sm:px-5 sm:py-3.5 print:px-5 print:py-3.5">
                <div className="grid grid-cols-1 gap-x-6 gap-y-2 text-[9.5pt] font-bold text-[#334155] sm:grid-cols-2 print:grid-cols-2">
                  <div className="truncate">الاسم: .................................................</div>
                  <div className="truncate">الفرقة / الشعبة: ...............................</div>
                  <div className="truncate">التاريخ: ...............................................</div>
                  <div className="truncate">
                    الدرجة: ............ {exam.totalPoints > 0 ? `/ ${exam.totalPoints}` : '(تدريب)'}
                  </div>
                </div>
              </div>
            )}

            {/* Chapters / Sections Contents Index */}
            {chapters.length > 0 && (
              <div className="mx-auto max-w-2xl space-y-2 text-right">
                <div className="text-[9.5pt] font-black text-[#475569]">أقسام وشباتر الامتحان</div>
                <div className="grid grid-cols-1 gap-1.5">
                  {chapters.map((ch, cIdx) => {
                    const firstNum = ch.items[0]?.globalNumber ?? 1;
                    const lastNum = ch.items[ch.items.length - 1]?.globalNumber ?? firstNum;
                    return (
                      <div
                        key={`${ch.unitTag}-${cIdx}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#dce8f5] bg-white px-3.5 py-2"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0B3C7D] font-mono text-[8.5pt] font-black text-white">
                            {cIdx + 1}
                          </span>
                          <span
                            dir={isPureLatin(ch.unitTag) ? 'ltr' : 'rtl'}
                            className="text-[9.5pt] font-black text-[#0f172a]"
                          >
                            {ch.unitTag}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-[8.5pt] font-bold text-[#0080FF]">
                          {ch.items.length} سؤال ({firstNum}–{lastNum})
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Clean ETQAN Footer */}
          <div className="border-t border-[#d6e6f7] pt-3 text-center">
            <p className="text-[9pt] font-extrabold tracking-wide text-[#64748b]">
              نسخة منظمة للطباعة والمذاكرة عبر
            </p>
            <p className="mt-0.5 font-heading text-[12pt] font-black text-[#0B3C7D]">
              منصة إتقان التعليمية — ETQAN
            </p>
          </div>
        </div>
      </section>
      </div>

      {/* ================================================================= */}
      {/* QUESTIONS BODY (REPEATING CLEAN A4 MARGINS & FOOTER ON EVERY PAGE) */}
      {/* ================================================================= */}
      <table className="etqan-print-frame">
        <thead>
          <tr>
            <td>
              <div className="etqan-print-frame-header-space" />
            </td>
          </tr>
        </thead>
        <tfoot>
          <tr>
            <td className="px-[11mm]">
              <div className="etqan-print-frame-footer-space flex items-center justify-between border-t border-[#e2edf8] text-[7.8pt] font-bold text-[#64748b]">
                <span>{courseLabel}</span>
                <span>{exam.title}</span>
              </div>
            </td>
          </tr>
        </tfoot>
        <tbody>
          <tr>
            <td className="etqan-print-frame-body">
              <div className={`space-y-5 sm:space-y-6 ${preview ? `${sheetCardClass} p-3.5 sm:p-8 print:p-0` : ''}`}>
        {/* Running Top Header */}
        <div className="flex items-center justify-between border-b border-[#d6e6f7] pb-2 text-[9pt] font-bold text-[#0B3C7D]">
          <span>{exam.title}</span>
          <span className="text-[#64748b]">{modeBadgeText}</span>
        </div>

        {chapters.map((chapter, chapterIdx) => {
          const firstNum = chapter.items[0]?.globalNumber ?? 1;
          const lastNum = chapter.items[chapter.items.length - 1]?.globalNumber ?? firstNum;
          const showChapterBanner = chapters.length > 1 || chapter.unitTag !== 'أسئلة الامتحان';

          return (
            <section
              key={`${chapter.unitTag}-${chapterIdx}`}
              className={`space-y-3.5 ${
                pageBreakPerChapter && chapterIdx > 0 ? 'etqan-pdf-page-break' : ''
              }`}
            >
              {/* Chapter Header Banner */}
              {showChapterBanner && (
                <div className="etqan-pdf-heading flex items-center justify-between gap-3 rounded-2xl border border-[#cde0f5] bg-[#f0f7ff] px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0B3C7D] font-mono text-[12pt] font-black text-white">
                      {chapterIdx + 1}
                    </div>
                    <div>
                      <h2
                        dir={isPureLatin(chapter.unitTag) ? 'ltr' : 'rtl'}
                        className="font-heading text-[13pt] font-black text-[#0B1F3A]"
                      >
                        {chapter.unitTag}
                      </h2>
                      <p className="text-[8.5pt] font-bold text-[#475569]">
                        الأسئلة من {firstNum} إلى {lastNum} ({chapter.items.length} سؤال)
                      </p>
                    </div>
                  </div>
                  {includeAnswers && (
                    <span className="rounded-full bg-[#ecfdf5] px-2.5 py-0.5 text-[8pt] font-black text-[#047857] ring-1 ring-[#a7f3d0]">
                      محلول
                    </span>
                  )}
                </div>
              )}

              {/* Optional In-Exam Quick Review Card Before Chapter Questions */}
              {includeUnitReviews && chapter.review && (
                <div className="etqan-pdf-avoid-break rounded-2xl border border-[#bfdbfe] bg-[#f8fbff] p-4">
                  <div className="mb-2 flex items-center gap-2">
                    <span className="inline-block h-4 w-1.5 rounded-full bg-[#0080FF]" />
                    <h3 className="font-heading text-[10.5pt] font-black text-[#0B3C7D]">
                      {chapter.review.title}
                    </h3>
                  </div>
                  {chapter.review.summary && (
                    <p
                      dir={getTextDirection(chapter.review.summary)}
                      className="mb-2 text-[9pt] leading-relaxed font-semibold text-[#334155]"
                    >
                      <RichMathText text={chapter.review.summary} />
                    </p>
                  )}
                  {chapter.review.bullets.length > 0 && (
                    <ul className="space-y-1 text-[8.8pt] leading-relaxed font-semibold text-[#1e293b]">
                      {chapter.review.bullets.map((b, bIdx) => (
                        <li key={bIdx} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0080FF]" />
                          <span className="flex-1">
                            <RichMathText text={b} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {chapter.review.sqlSyntax && (
                    <pre
                      dir="ltr"
                      className="mt-2.5 max-w-full overflow-x-hidden whitespace-pre-wrap break-words rounded-xl bg-[#0D1526] p-3 text-left font-mono text-[8.2pt] leading-relaxed"
                    >
                      <code>{renderSqlHighlighted(chapter.review.sqlSyntax)}</code>
                    </pre>
                  )}
                  {chapter.review.traps && chapter.review.traps.length > 0 && (
                    <div className="mt-2.5 rounded-xl border border-[#fdba74] bg-[#fff7ed] px-3 py-2">
                      <div className="text-[8.5pt] font-black text-[#c2410c]">
                        فخاخ الامتحان الشائعة:
                      </div>
                      <ul className="mt-1 space-y-0.5 text-[8.4pt] font-semibold text-[#7c2d12]">
                        {chapter.review.traps.map((t, tIdx) => (
                          <li key={tIdx}>
                            • <RichMathText text={t} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* Question Cards */}
              <div className="space-y-3.5">
                {chapter.items.map(({ question: q, globalNumber }) => {
                  const key = includeAnswers ? keys[q.id] : undefined;
                  const { badge: originBadge, body: promptBody } = splitPromptOriginBadge(q.prompt);
                  const promptDir = getTextDirection(promptBody);
                  const opts = q.options ?? [];
                  const useTwoColOpts =
                    opts.length >= 2 &&
                    opts.length <= 6 &&
                    opts.every((o) => o.text.length <= 90 && !o.text.includes('\n'));

                  return (
                    <article
                      key={q.id}
                      className="etqan-pdf-avoid-break rounded-2xl border border-[#dce8f5] bg-white p-4"
                    >
                      {/* Question Header Row */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-[9.5pt] font-black text-white ${
                              q.questionType === 'coding' ? 'bg-[#0284c7]' : 'bg-[#10B981]'
                            }`}
                          >
                            {globalNumber}
                          </span>
                          <span className="rounded-full bg-[#f1f5f9] px-2.5 py-0.5 text-[8pt] font-extrabold text-[#334155]">
                            {QUESTION_TYPE_LABELS[q.questionType]}
                          </span>
                        </div>
                        <span className="font-mono text-[8.5pt] font-bold text-[#64748b]">
                          {q.questionType === 'coding' || q.rawPoints === 0
                            ? 'تدريب بدون درجات'
                            : `${q.rawPoints} ${q.rawPoints === 1 ? 'درجة' : 'درجات'}`}
                        </span>
                      </div>

                      {/* Soft Tinted Prompt Box (Exact In-Platform Feel) */}
                      <div className="rounded-xl bg-[#f8fbff] px-3.5 py-3">
                        {originBadge && (
                          <div
                            dir="rtl"
                            className="mb-2 inline-block rounded-full border border-[#fde68a] bg-[#fffbeb] px-2.5 py-0.5 text-[8pt] font-extrabold text-[#92400e]"
                          >
                            ★ {originBadge}
                          </div>
                        )}
                        <div
                          dir={promptDir}
                          className={`whitespace-pre-line font-heading text-[10.5pt] font-extrabold leading-relaxed text-[#0B1F3A] ${
                            promptDir === 'ltr' ? 'text-left' : 'text-right'
                          }`}
                        >
                          <RichMathText text={promptBody} />
                        </div>

                        {q.imageUrl && (
                          <ProtectedImage
                            src={q.imageUrl}
                            alt={`صورة السؤال ${globalNumber}`}
                            className="mt-2.5 max-h-56 rounded-xl border border-[#dce8f5] object-contain"
                          />
                        )}

                        {q.mathLatex && (
                          <div className="mt-2">
                            <MathBlock latex={q.mathLatex} />
                          </div>
                        )}

                        {q.codeSnippet && (
                          <pre
                            dir="ltr"
                            className="mt-2.5 max-w-full overflow-x-hidden whitespace-pre-wrap break-words rounded-xl bg-[#0D1526] p-3 text-left font-mono text-[8.5pt] leading-relaxed text-[#e2e8f0]"
                          >
                            {q.codeLanguage && (
                              <div className="mb-1 text-[7.5pt] font-bold uppercase tracking-wider text-[#38bdf8]">
                                {q.codeLanguage}
                              </div>
                            )}
                            <code>
                              {q.codeLanguage?.toLowerCase() === 'sql'
                                ? renderSqlHighlighted(q.codeSnippet)
                                : q.codeSnippet}
                            </code>
                          </pre>
                        )}
                      </div>

                      {/* Answer Area by Question Type */}
                      <div className="mt-3">
                        {/* 1. Single Choice / Multiple Choice */}
                        {(q.questionType === 'single_choice' ||
                          q.questionType === 'multiple_choice') && (
                          <div
                            className={
                              useTwoColOpts
                                ? 'grid grid-cols-1 gap-2 sm:grid-cols-2 print:grid-cols-2'
                                : 'space-y-1.5'
                            }
                          >
                            {opts.map((opt, idx) => {
                              const isCorrect =
                                includeAnswers &&
                                (q.questionType === 'single_choice'
                                  ? key?.correctAnswer === opt.id
                                  : Array.isArray(key?.correctAnswer) &&
                                    key.correctAnswer.includes(opt.id));
                              const optDir = getTextDirection(opt.text);

                              return (
                                <div
                                  key={opt.id}
                                  className={`flex min-w-0 max-w-full items-start justify-between gap-2 overflow-hidden rounded-xl border px-3 py-2 text-[9.3pt] font-bold ${
                                    isCorrect
                                      ? 'border-[#10B981] bg-[#ecfdf5] text-[#065f46]'
                                      : 'border-[#dce8f5] bg-white text-[#1e293b]'
                                  }`}
                                >
                                  <div className="flex min-w-0 flex-1 items-start gap-2">
                                    <span
                                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-mono text-[8.5pt] font-black ${
                                        isCorrect
                                          ? 'bg-[#10B981] text-white'
                                          : 'bg-[#f1f5f9] text-[#475569]'
                                      }`}
                                    >
                                      {OPTION_LETTERS[idx] ?? idx + 1}
                                    </span>
                                    <span
                                      dir={optDir}
                                      className={`min-w-0 flex-1 whitespace-pre-line leading-snug ${
                                        optDir === 'ltr' ? 'text-left' : 'text-right'
                                      }`}
                                    >
                                      <RichMathText text={opt.text} />
                                    </span>
                                  </div>
                                  {isCorrect && (
                                    <span className="shrink-0 font-mono text-[10pt] font-black text-[#059669]">
                                      ✓
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* 2. True / False */}
                        {q.questionType === 'true_false' && (
                          <div className="grid grid-cols-2 gap-2.5">
                            {[
                              { value: true, label: 'صح (True)' },
                              { value: false, label: 'خطأ (False)' },
                            ].map((item) => {
                              const isCorrect =
                                includeAnswers && key?.correctAnswer === item.value;
                              return (
                                <div
                                  key={String(item.value)}
                                  className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-[9.5pt] font-black ${
                                    isCorrect
                                      ? 'border-[#10B981] bg-[#ecfdf5] text-[#065f46]'
                                      : 'border-[#dce8f5] bg-white text-[#334155]'
                                  }`}
                                >
                                  <span>{item.label}</span>
                                  {isCorrect && (
                                    <span className="font-mono text-[10pt] text-[#059669]">✓</span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* 3. Fill in the Blank */}
                        {q.questionType === 'fill_blank' && (
                          includeAnswers && key?.correctAnswer ? (
                            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#10B981] bg-[#ecfdf5] px-3.5 py-2 text-[9.5pt] font-extrabold text-[#065f46]">
                              <span>الإجابة الصحيحة:</span>
                              <span
                                dir={getTextDirection(String(key.correctAnswer))}
                                className="rounded-lg bg-white px-2.5 py-0.5 font-mono text-[#047857] ring-1 ring-[#a7f3d0]"
                              >
                                {String(key.correctAnswer)}
                              </span>
                              {key.acceptedAnswers && key.acceptedAnswers.length > 1 && (
                                <span className="text-[8.2pt] font-semibold text-[#047857]">
                                  (صيغ مقبولة: {key.acceptedAnswers.join(' / ')})
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="rounded-xl border border-dashed border-[#cbd5e1] bg-[#f8fafc] px-3.5 py-2.5 text-[9pt] font-bold text-[#64748b]">
                              الإجابة: ....................................................................................
                            </div>
                          )
                        )}

                        {/* 4. Matching */}
                        {q.questionType === 'matching' &&
                          q.matchingLeft &&
                          q.matchingRight && (() => {
                            const correctMap =
                              includeAnswers &&
                              key?.correctAnswer &&
                              typeof key.correctAnswer === 'object' &&
                              !Array.isArray(key.correctAnswer)
                                ? (key.correctAnswer as Record<string, string>)
                                : null;

                            if (correctMap) {
                              return (
                                <div className="overflow-x-auto rounded-xl border border-[#cbd5e1]">
                                  <table className="etqan-pdf-table w-full border-collapse text-[9pt]">
                                    <thead>
                                      <tr className="bg-[#0B3C7D] text-white">
                                        <th className="w-[45%] px-3 py-1.5 text-right font-black">
                                          العمود (أ)
                                        </th>
                                        <th className="px-3 py-1.5 text-right font-black">
                                          المقابل الصحيح — العمود (ب)
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {q.matchingLeft.map((left, idx) => {
                                        const rightObj = q.matchingRight?.find(
                                          (r) => r.id === correctMap[left.id]
                                        );
                                        return (
                                          <tr
                                            key={left.id}
                                            className={`border-t border-[#e2e8f0] ${
                                              idx % 2 === 1 ? 'bg-[#f8fbff]' : 'bg-white'
                                            }`}
                                          >
                                            <td className="px-3 py-1.5 font-extrabold text-[#0B3C7D]">
                                              <span className="ml-1.5 font-mono text-[8.5pt]">
                                                {idx + 1}.
                                              </span>
                                              <RichMathText text={left.text} />
                                            </td>
                                            <td className="px-3 py-1.5 font-bold text-[#065f46]">
                                              ✓{' '}
                                              <RichMathText text={rightObj?.text ?? '—'} />
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              );
                            }

                            const maxRows = Math.max(q.matchingLeft.length, q.matchingRight.length);
                            return (
                              <div className="overflow-x-auto rounded-xl border border-[#cbd5e1]">
                                <table className="etqan-pdf-table w-full border-collapse text-[9pt]">
                                  <thead>
                                    <tr className="bg-[#0B3C7D] text-white">
                                      <th className="w-[44%] px-3 py-1.5 text-right font-black">
                                        العمود (أ)
                                      </th>
                                      <th className="w-[12%] px-2 py-1.5 text-center font-black">
                                        الإجابة
                                      </th>
                                      <th className="w-[44%] px-3 py-1.5 text-right font-black">
                                        العمود (ب)
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {Array.from({ length: maxRows }).map((_, idx) => {
                                      const left = q.matchingLeft?.[idx];
                                      const right = q.matchingRight?.[idx];
                                      return (
                                        <tr
                                          key={idx}
                                          className={`border-t border-[#e2e8f0] ${
                                            idx % 2 === 1 ? 'bg-[#f8fbff]' : 'bg-white'
                                          }`}
                                        >
                                          <td className="px-3 py-1.5 font-bold text-[#0f172a]">
                                            {left ? (
                                              <>
                                                <span className="ml-1.5 font-mono font-black text-[#0B3C7D]">
                                                  {idx + 1}.
                                                </span>
                                                <RichMathText text={left.text} />
                                              </>
                                            ) : null}
                                          </td>
                                          <td className="px-2 py-1.5 text-center font-mono text-[#64748b]">
                                            ( &nbsp;&nbsp; )
                                          </td>
                                          <td className="px-3 py-1.5 font-semibold text-[#1e293b]">
                                            {right ? (
                                              <>
                                                <span className="ml-1.5 font-black text-[#0080FF]">
                                                  {ARABIC_CHOICE_LETTERS[idx] ?? idx + 1})
                                                </span>
                                                <RichMathText text={right.text} />
                                              </>
                                            ) : null}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            );
                          })()}

                        {/* 5. Essay */}
                        {q.questionType === 'essay' && (() => {
                          const modelText =
                            typeof key?.correctAnswer === 'string' && key.correctAnswer.trim()
                              ? key.correctAnswer.trim()
                              : key?.gradingInstructions?.trim() || '';
                          const isModelSql =
                            /^(CREATE|SELECT|ALTER|INSERT|UPDATE|DELETE|WITH|DROP)\b/i.test(modelText);

                          return includeAnswers ? (
                            <div className="space-y-2 rounded-xl border border-[#10B981] bg-[#ecfdf5] p-3">
                              <div className="text-[8.5pt] font-black text-[#047857]">
                                الحل النموذجي:
                              </div>
                              {modelText &&
                                (isModelSql ? (
                                  <pre
                                    dir="ltr"
                                    className="max-w-full overflow-x-hidden whitespace-pre-wrap break-words rounded-lg bg-[#0D1526] p-3 text-left font-mono text-[8.5pt] leading-relaxed text-[#e2e8f0]"
                                  >
                                    <code>{renderSqlHighlighted(modelText)}</code>
                                  </pre>
                                ) : (
                                  <div
                                    dir={getTextDirection(modelText)}
                                    className="whitespace-pre-line text-[9pt] leading-relaxed font-semibold text-[#064e3b]"
                                  >
                                    <RichMathText text={modelText} />
                                  </div>
                                ))}
                              {key?.answerImage && (
                                <ProtectedImage
                                  src={key.answerImage}
                                  alt="صورة الحل النموذجي"
                                  className="max-h-56 rounded-lg border border-[#a7f3d0] object-contain"
                                />
                              )}
                            </div>
                          ) : (
                            <div className="space-y-4 rounded-xl border border-dashed border-[#cbd5e1] bg-[#f8fafc] px-4 py-4">
                              <div className="border-b border-dotted border-[#cbd5e1]" />
                              <div className="border-b border-dotted border-[#cbd5e1]" />
                              <div className="border-b border-dotted border-[#cbd5e1]" />
                              <div className="border-b border-dotted border-[#cbd5e1]" />
                            </div>
                          );
                        })()}

                        {/* 6. Coding (SSMS SQL Practice Box) */}
                        {q.questionType === 'coding' && (
                          includeAnswers &&
                          (typeof key?.correctAnswer === 'string' || key?.gradingInstructions) ? (
                            <div className="overflow-hidden rounded-xl border border-[#10B981]">
                              <div className="flex items-center justify-between bg-[#065f46] px-3 py-1.5 text-[8.5pt] font-black text-white">
                                <span>الحل النموذجي ({(q.codeLanguage || 'SQL').toUpperCase()})</span>
                                <span className="font-mono text-[7.5pt] text-[#a7f3d0]">
                                  Model Query
                                </span>
                              </div>
                              <pre
                                dir="ltr"
                                className="max-w-full overflow-x-hidden whitespace-pre-wrap break-words bg-[#0D1526] p-3 text-left font-mono text-[8.8pt] leading-relaxed text-[#e2e8f0]"
                              >
                                <code>
                                  {(q.codeLanguage || 'sql').toLowerCase() === 'sql'
                                    ? renderSqlHighlighted(
                                        typeof key.correctAnswer === 'string'
                                          ? key.correctAnswer
                                          : key.gradingInstructions ?? ''
                                      )
                                    : typeof key.correctAnswer === 'string'
                                      ? key.correctAnswer
                                      : key.gradingInstructions ?? ''}
                                </code>
                              </pre>
                            </div>
                          ) : (
                            <div className="overflow-hidden rounded-xl border border-[#cbd5e1] bg-[#f8fafc]">
                              <div className="flex items-center justify-between border-b border-[#e2e8f0] bg-[#eef2f6] px-3 py-1 text-[8pt] font-bold text-[#475569]">
                                <span>مساحة كتابة الكود ({(q.codeLanguage || 'SQL').toUpperCase()})</span>
                                <span dir="ltr" className="font-mono text-[7.5pt]">
                                  -- Write your query below
                                </span>
                              </div>
                              <div dir="ltr" className="space-y-3.5 px-3 py-3 font-mono text-[8pt] text-[#94a3b8]">
                                {[1, 2, 3, 4, 5].map((lineNum) => (
                                  <div
                                    key={lineNum}
                                    className="flex items-center gap-3 border-b border-dotted border-[#cbd5e1] pb-1"
                                  >
                                    <span className="w-4 select-none text-right">{lineNum}</span>
                                    <span className="flex-1" />
                                  </div>
                                ))}
                              </div>
                            </div>
                          )
                        )}
                      </div>

                      {/* Warm Amber Lecture Explanation Callout (Solved Mode Only — No Question Translation) */}
                      {includeAnswers && includeExplanations && key?.explanation?.trim() && (
                        <div className="mt-3 rounded-xl border border-[#fdba74] bg-[#fff7ed] px-3.5 py-2.5">
                          <div className="mb-1 flex items-center gap-1.5 text-[8.5pt] font-black text-[#c2410c]">
                            <span>★</span>
                            <span>شرح الإجابة (ليه الإجابة دي صح)</span>
                          </div>
                          <div
                            dir={getTextDirection(key.explanation)}
                            className="whitespace-pre-line text-[8.8pt] leading-relaxed font-semibold text-[#7c2d12]"
                          >
                            <RichMathText text={key.explanation} />
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}

        {/* Closing Brand Strip */}
        <div className="mt-6 flex items-center justify-between border-t border-[#d6e6f7] pt-3 text-[8.5pt] font-bold text-[#64748b]">
          <span>{courseLabel}</span>
          <span>بالتوفيق في الامتحان ✨</span>
        </div>
      </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
};
