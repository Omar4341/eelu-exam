import React, { useMemo } from 'react';
import { RichMathText, getTextDirection } from './MathBlock';
import { parseKeyPointVisual } from '../lib/studyGuideFormat';
import type { ChapterStudyGuide, Exam, Folder, StudyDefinitionItem } from '../types/domain';

interface StudyGuidePdfSheetProps {
  guide: ChapterStudyGuide;
  exam: Exam;
  folder?: Folder;
}

function isPureLatin(text: string): boolean {
  const ar = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const en = (text.match(/[A-Za-z]/g) ?? []).length;
  return en > 0 && ar === 0;
}

function renderStyledBullet(line: string): React.ReactNode {
  const m = /^([^:：]{2,42})([:：])\s+(.+)$/.exec(line);
  if (!m) {
    return <RichMathText text={line} />;
  }
  return (
    <>
      <strong className="font-black text-[#0B3C7D]">
        <RichMathText text={m[1]} />
        {m[2]}
      </strong>{' '}
      <RichMathText text={m[3]} />
    </>
  );
}

/**
 * Print-engineered A4 ETQAN Study Sheet rendered exclusively for PDF export (`window.print()`).
 * Inspired by clean editorial study guides with ETQAN's signature navy/sky palette,
 * crisp structured comparison tables, warm orange Exam Traps callouts, and a 2-column
 * Scientific Terms Bank — zero personal names, zero watermarks, 100% selectable vector text.
 */
export const StudyGuidePdfSheet: React.FC<StudyGuidePdfSheetProps> = ({
  guide,
  exam,
  folder,
}) => {
  const parsedKeyPoints = useMemo(
    () => guide.keyPoints.map((kp, idx) => ({ kp, idx, visual: parseKeyPointVisual(kp) })),
    [guide.keyPoints]
  );

  const mainKeyPoints = useMemo(
    () => parsedKeyPoints.filter((entry) => entry.visual.kind !== 'trap'),
    [parsedKeyPoints]
  );

  const trapKeyPoints = useMemo(
    () => parsedKeyPoints.filter((entry) => entry.visual.kind === 'trap'),
    [parsedKeyPoints]
  );

  const tablesCount = useMemo(
    () => parsedKeyPoints.filter((entry) => entry.visual.kind === 'table').length,
    [parsedKeyPoints]
  );

  const groupedDefinitions = useMemo(() => {
    const groups: Array<{ tag: string; items: StudyDefinitionItem[] }> = [];
    const byTag = new Map<string, StudyDefinitionItem[]>();
    for (const def of guide.definitions) {
      const key = def.tag?.trim() || 'التعريفات الأساسية';
      let list = byTag.get(key);
      if (!list) {
        list = [];
        byTag.set(key, list);
        groups.push({ tag: key, items: list });
      }
      list.push(def);
    }
    return groups;
  }, [guide.definitions]);

  const distinctTags = useMemo(
    () => groupedDefinitions.map((g) => g.tag).filter((t) => t !== 'التعريفات الأساسية'),
    [groupedDefinitions]
  );

  const courseLabel = folder?.title ? `${folder.title} · منصة إتقان (ETQAN)` : 'منصة إتقان التعليمية — ETQAN';

  return (
    <div
      dir="rtl"
      className="etqan-pdf-sheet hidden print:block"
      aria-hidden="true"
    >
      {/* ================================================================= */}
      {/* COVER + QUICK OVERVIEW & CONTENTS (PAGE 1)                        */}
      {/* ================================================================= */}
      <div className="etqan-pdf-cover-wrap">
      <section className="etqan-pdf-cover relative overflow-hidden rounded-[22px] border border-dashed border-[#b6d4f2] bg-[#f8fbff] p-7">
        {/* Delicate inner frame */}
        <div className="pointer-events-none absolute inset-2.5 rounded-[16px] border border-[#dceafa]" />
        {/* Soft corner glows */}
        <div className="pointer-events-none absolute -top-14 -left-14 h-44 w-44 rounded-full bg-[#0080FF]/10" />
        <div className="pointer-events-none absolute -right-14 -bottom-14 h-44 w-44 rounded-full bg-[#F59E0B]/10" />

        {/* Decorative subtle geometric nodes SVG */}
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

        <div className="relative z-10 flex min-h-[252mm] flex-col justify-between py-4">
          {/* Top Brand Strip */}
          <div className="flex items-center justify-between border-b border-[#d6e6f7] pb-3 text-[10pt] font-bold text-[#0B3C7D]">
            <span>{courseLabel}</span>
            <span className="font-mono text-[9pt] text-[#475569]">ملخص مذاكرة منظم</span>
          </div>

          {/* Center Hero Lockup */}
          <div className="my-auto space-y-6 py-6 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#0B3C7D] font-heading text-lg font-black text-white shadow-sm">
              إتقان
            </div>

            <div className="space-y-2">
              <p className="text-[10.5pt] font-bold text-[#475569]">
                {folder?.title ? `${folder.title} · ${exam.title}` : exam.title}
              </p>
              <h1 className="font-heading text-[24pt] font-black leading-snug text-[#0B1F3A]">
                {guide.title}
              </h1>
              {guide.subtitle && (
                <p className="mx-auto max-w-xl text-[11pt] font-semibold text-[#334155]">
                  <RichMathText text={guide.subtitle} />
                </p>
              )}
            </div>

            <div className="mx-auto w-28 border-t-2 border-dashed border-[#f59e0b]" />

            {/* 3 Summary Stat Cards (Like Reference PDF Cover) */}
            <div className="mx-auto grid max-w-lg grid-cols-3 gap-3.5">
              <div className="rounded-2xl border border-[#d6e6f7] bg-white px-3 py-4 text-center">
                <div className="font-mono text-[18pt] font-black text-[#0B3C7D]">
                  {guide.definitions.length}
                </div>
                <div className="mt-0.5 text-[9.5pt] font-bold text-[#475569]">
                  تعريف ومصطلح
                </div>
              </div>
              <div className="rounded-2xl border border-[#d6e6f7] bg-white px-3 py-4 text-center">
                <div className="font-mono text-[18pt] font-black text-[#0080FF]">
                  {tablesCount > 0 ? tablesCount : guide.keyPoints.length}
                </div>
                <div className="mt-0.5 text-[9.5pt] font-bold text-[#475569]">
                  {tablesCount > 0 ? 'جداول ومقارنات' : 'نقاط رئيسية'}
                </div>
              </div>
              <div className="rounded-2xl border border-[#fed7aa] bg-[#fffaf5] px-3 py-4 text-center">
                <div className="font-mono text-[18pt] font-black text-[#ea580c]">
                  {trapKeyPoints.length > 0 ? trapKeyPoints.length : '★'}
                </div>
                <div className="mt-0.5 text-[9.5pt] font-bold text-[#9a3412]">
                  {trapKeyPoints.length > 0 ? 'فخاخ الامتحان' : 'ملخص الامتحان'}
                </div>
              </div>
            </div>

            {/* Overview Box right on Cover */}
            {guide.overview && (
              <div className="mx-auto max-w-2xl rounded-2xl border border-[#d6e6f7] bg-white px-5 py-4 text-right">
                <div className="mb-1.5 flex items-center gap-2 text-[10pt] font-black text-[#0B3C7D]">
                  <span className="inline-block h-3.5 w-1.5 rounded-full bg-[#0080FF]" />
                  <span>نظرة عامة على الفصل</span>
                </div>
                <p
                  dir={getTextDirection(guide.overview)}
                  className="text-[10pt] leading-relaxed font-semibold text-[#334155]"
                >
                  <RichMathText text={guide.overview} />
                </p>
              </div>
            )}

            {/* Quick Section Index */}
            <div className="mx-auto max-w-2xl space-y-2 text-right">
              <div className="text-[9.5pt] font-black text-[#475569]">محتويات الملف</div>
              <div className="grid grid-cols-1 gap-2">
                {guide.keyPoints.length > 0 && (
                  <div className="flex items-center justify-between rounded-xl border border-[#dce8f5] bg-white px-4 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0B3C7D] font-mono text-[9pt] font-black text-white">
                        1
                      </span>
                      <span className="text-[10pt] font-black text-[#0f172a]">
                        المقارنات والجداول والنقاط الأساسية
                      </span>
                    </div>
                    <span className="font-mono text-[9pt] font-bold text-[#0080FF]">
                      {guide.keyPoints.length} بند
                    </span>
                  </div>
                )}
                {guide.definitions.length > 0 && (
                  <div className="flex items-center justify-between rounded-xl border border-[#dce8f5] bg-white px-4 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0080FF] font-mono text-[9pt] font-black text-white">
                        {guide.keyPoints.length > 0 ? '2' : '1'}
                      </span>
                      <div>
                        <div className="text-[10pt] font-black text-[#0f172a]">
                          بنك المصطلحات والتعريفات (Scientific Terms Bank)
                        </div>
                        {distinctTags.length > 0 && (
                          <div className="text-[8.5pt] font-semibold text-[#64748b]">
                            {distinctTags.join(' · ')}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="font-mono text-[9pt] font-bold text-[#0080FF]">
                      {guide.definitions.length} مصطلح
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Clean ETQAN Footer (Zero Personal Names) */}
          <div className="border-t border-[#d6e6f7] pt-3 text-center">
            <p className="text-[9pt] font-extrabold tracking-wide text-[#64748b]">
              إعداد وتنظيم آلي للمذاكرة عبر
            </p>
            <p className="mt-0.5 font-heading text-[12pt] font-black text-[#0B3C7D]">
              منصة إتقان التعليمية — ETQAN
            </p>
          </div>
        </div>
      </section>
      </div>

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
                <span>{guide.title}</span>
              </div>
            </td>
          </tr>
        </tfoot>
        <tbody>
          <tr>
            <td className="etqan-print-frame-body space-y-6">
      {/* ================================================================= */}
      {/* SECTION 1: TABLES, COMPARISONS, KEY RULES & EXAM TRAPS            */}
      {/* ================================================================= */}
      {guide.keyPoints.length > 0 && (
        <section className="space-y-5">
          {/* Running Section Header */}
          <div className="flex items-center justify-between border-b border-[#d6e6f7] pb-2 text-[9pt] font-bold text-[#0B3C7D]">
            <span>{guide.title}</span>
            <span className="text-[#64748b]">المقارنات والجداول</span>
          </div>

          {/* Chapter-Style Section Banner */}
          <div className="flex items-center gap-3 pb-1">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#0B3C7D] font-mono text-[14pt] font-black text-white">
              1
            </div>
            <div>
              <h2 className="font-heading text-[16pt] font-black text-[#0B1F3A]">
                المقارنات والجداول والنقاط الأساسية
              </h2>
              <p className="text-[9.5pt] font-semibold text-[#64748b]">
                ملخص منظم في جداول وقواعد سريعة للمراجعة قبل الامتحان
              </p>
            </div>
          </div>

          {/* Main Tables & Notes */}
          <div className="space-y-4">
            {mainKeyPoints.map(({ kp, visual }) => (
              <div key={kp.id} className="etqan-pdf-block space-y-2">
                {/* Editorial Section Subheading with Vertical Navy Pill */}
                <div className="etqan-pdf-heading flex flex-wrap items-center gap-2">
                  <span className="inline-block h-4 w-1.5 shrink-0 rounded-full bg-[#0B3C7D]" />
                  <h3
                    dir={isPureLatin(kp.title) ? 'ltr' : 'rtl'}
                    className="font-heading text-[12pt] font-black text-[#0B1F3A]"
                  >
                    <RichMathText text={kp.title} />
                  </h3>
                  {visual.badge && (
                    <span className="rounded-full bg-[#fff7ed] px-2 py-0.5 text-[8.5pt] font-extrabold text-[#c2410c] ring-1 ring-[#fed7aa]">
                      ★ {visual.badge}
                    </span>
                  )}
                </div>

                {visual.leadText && (
                  <p
                    dir={getTextDirection(visual.leadText)}
                    className="text-[9.5pt] leading-relaxed font-semibold text-[#334155]"
                  >
                    <RichMathText text={visual.leadText} />
                  </p>
                )}

                {visual.kind === 'table' && visual.table ? (
                  <div className="overflow-hidden rounded-xl border border-[#cbd5e1] bg-white">
                    <table className="etqan-pdf-table w-full border-collapse text-[9.5pt]">
                      <thead>
                        <tr className="bg-[#0B3C7D] text-white">
                          {visual.table.headers.map((header, hIdx) => (
                            <th
                              key={hIdx}
                              dir={getTextDirection(header)}
                              className="px-3 py-2 text-right font-heading text-[9.5pt] font-black"
                            >
                              <RichMathText text={header} />
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {visual.table.rows.map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className={`border-t border-[#e2e8f0] ${
                              rIdx % 2 === 1 ? 'bg-[#f5f9ff]' : 'bg-white'
                            }`}
                          >
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                dir={getTextDirection(cell)}
                                className={`px-3 py-2 align-top leading-relaxed ${
                                  cIdx === 0
                                    ? 'w-[24%] font-black text-[#0B3C7D]'
                                    : 'font-semibold text-[#1e293b]'
                                }`}
                              >
                                <RichMathText text={cell} />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#dce8f5] border-r-4 border-r-[#0080FF] bg-white px-4 py-3">
                    {visual.bullets.length > 1 ? (
                      <ul className="space-y-1.5 text-[9.5pt] leading-relaxed font-semibold text-[#1e293b]">
                        {visual.bullets.map((line, lIdx) => (
                          <li
                            key={lIdx}
                            dir={getTextDirection(line)}
                            className="flex items-start gap-2"
                          >
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0080FF]" />
                            <span className="flex-1">{renderStyledBullet(line)}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p
                        dir={getTextDirection(kp.body)}
                        className="whitespace-pre-line text-[9.5pt] leading-relaxed font-semibold text-[#1e293b]"
                      >
                        <RichMathText text={kp.body} />
                      </p>
                    )}
                  </div>
                )}

                {visual.trailingText && (
                  <p
                    dir={getTextDirection(visual.trailingText)}
                    className="text-[9pt] leading-relaxed font-semibold text-[#475569]"
                  >
                    <RichMathText text={visual.trailingText} />
                  </p>
                )}
              </div>
            ))}

            {/* Signature Warm Orange Exam Traps Callout Boxes */}
            {trapKeyPoints.map(({ kp, visual }) => (
              <div
                key={kp.id}
                className="etqan-pdf-avoid-break rounded-2xl border border-[#fdba74] bg-[#fff7ed] p-4"
              >
                <div className="mb-2 flex items-center gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#ea580c] font-mono text-[9.5pt] font-black text-white">
                    !
                  </span>
                  <h3 className="font-heading text-[11pt] font-black text-[#c2410c]">
                    <RichMathText text={kp.title} />
                  </h3>
                </div>
                <ul className="space-y-1.5 text-[9.5pt] leading-relaxed font-semibold text-[#7c2d12]">
                  {(visual.bullets.length > 0 ? visual.bullets : [kp.body]).map((line, lIdx) => (
                    <li
                      key={lIdx}
                      dir={getTextDirection(line)}
                      className="flex items-start gap-2"
                    >
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#ea580c]" />
                      <span className="flex-1">{renderStyledBullet(line)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ================================================================= */}
      {/* SECTION 2: SCIENTIFIC TERMS BANK (2-COLUMN COMPACT PRINT GRID)    */}
      {/* ================================================================= */}
      {guide.definitions.length > 0 && (
        <section className={guide.keyPoints.length > 0 ? 'etqan-pdf-page-break space-y-4' : 'space-y-4'}>
          {/* Running Section Header */}
          <div className="flex items-center justify-between border-b border-[#d6e6f7] pb-2 text-[9pt] font-bold text-[#0B3C7D]">
            <span>{guide.title}</span>
            <span className="text-[#64748b]">بنك المصطلحات والتعريفات</span>
          </div>

          {/* Section Banner */}
          <div className="flex items-center gap-3 pb-1">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#0B3C7D] font-mono text-[11pt] font-black text-white">
              A–Z
            </div>
            <div>
              <h2 className="font-heading text-[16pt] font-black text-[#0B1F3A]">
                بنك المصطلحات والتعريفات
              </h2>
              <p className="text-[9.5pt] font-semibold text-[#64748b]">
                تعريفات مختصرة بصياغة الامتحان مع الشرح السريع والأمثلة ({guide.definitions.length} مصطلح)
              </p>
            </div>
          </div>

          {/* Grouped 2-Column Term Cards (Matching Reference PDF Pages 23-27) */}
          <div className="space-y-4">
            {groupedDefinitions.map((group) => (
              <div key={group.tag} className="space-y-2">
                {groupedDefinitions.length > 1 && (
                  <div className="etqan-pdf-heading flex items-center gap-2 pt-1">
                    <span className="inline-block h-3.5 w-1.5 rounded-full bg-[#0080FF]" />
                    <h3
                      dir={isPureLatin(group.tag) ? 'ltr' : 'rtl'}
                      className="font-heading text-[11pt] font-black text-[#0B3C7D]"
                    >
                      {group.tag}
                    </h3>
                    <span className="font-mono text-[8.5pt] font-bold text-[#64748b]">
                      ({group.items.length})
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  {group.items.map((item) => {
                    const termDir = getTextDirection(item.term);
                    const defDir = getTextDirection(item.definition);
                    return (
                      <article
                        key={item.id}
                        className="etqan-pdf-avoid-break rounded-xl border border-[#dce8f5] bg-white p-3"
                      >
                        <h4
                          dir={termDir}
                          className={`font-heading text-[10pt] font-black leading-snug text-[#0B3C7D] ${
                            isPureLatin(item.term) ? 'text-left' : 'text-right'
                          }`}
                        >
                          <RichMathText text={item.term} />
                        </h4>
                        <p
                          dir={defDir}
                          className={`mt-1 text-[9pt] leading-relaxed font-semibold text-[#1e293b] ${
                            defDir === 'ltr' ? 'text-left' : 'text-right'
                          }`}
                        >
                          <RichMathText text={item.definition} />
                        </p>
                        {item.arabicNote && (
                          <p
                            dir="rtl"
                            className="mt-1.5 rounded-lg bg-[#f0f7ff] px-2 py-1 text-right text-[8.5pt] leading-relaxed font-bold text-[#075985]"
                          >
                            <RichMathText text={item.arabicNote} />
                          </p>
                        )}
                        {item.example && (
                          <p
                            dir={getTextDirection(item.example)}
                            className="mt-1 text-[8.5pt] font-semibold text-[#475569]"
                          >
                            <span className="font-black text-[#0f172a]">مثال: </span>
                            <RichMathText text={item.example} />
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Closing Brand Strip */}
          <div className="mt-6 flex items-center justify-between border-t border-[#d6e6f7] pt-3 text-[8.5pt] font-bold text-[#64748b]">
            <span>{courseLabel}</span>
            <span>بالتوفيق في الامتحان ✨</span>
          </div>
        </section>
      )}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
};
