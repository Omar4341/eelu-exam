import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ExamPdfSheet } from '../src/components/ExamPdfSheet';
import type { Exam, Folder, QuestionKey, StudentQuestion, UnitQuickReview } from '../src/types/domain';

const sampleFolder: Folder = {
  id: 'fld-db',
  parentId: null,
  academicYearId: 2,
  title: 'Database Systems',
  code: 'CS214',
  description: 'Year 2 DB course',
  icon: 'database',
};

const sampleExam: Exam = {
  id: 'ex-db-1',
  folderId: 'fld-db',
  title: 'كويزات الكويري و SQL — كويز 1 و 2',
  description: 'اختبار عملي ونظري',
  durationMinutes: null,
  totalPoints: 2,
  equalWeight: false,
  maxAttempts: 0,
  reviewPolicy: 'after_submit',
  isPublished: true,
  allowPdfDownload: true,
  currentVersionId: 'v1',
  createdAt: '2026-12-31T00:00:00Z',
};

const sampleQuestions: StudentQuestion[] = [
  {
    id: 'q1',
    examId: 'ex-db-1',
    questionType: 'single_choice',
    prompt: 'Which keyword removes duplicate rows?',
    options: [
      { id: 'a', text: 'ALL' },
      { id: 'b', text: 'DISTINCT' },
    ],
    rawPoints: 1,
    unitTag: 'Chapter 3: Introduction to SQL',
    sortOrder: 1,
  },
  {
    id: 'q2',
    examId: 'ex-db-1',
    questionType: 'fill_blank',
    prompt: 'The SQL clause used to filter grouped rows is ________.',
    rawPoints: 1,
    unitTag: 'Chapter 3: Introduction to SQL',
    sortOrder: 2,
  },
  {
    id: 'q3',
    examId: 'ex-db-1',
    questionType: 'coding',
    prompt: 'Write a SQL query to select all employees.',
    codeLanguage: 'sql',
    rawPoints: 0,
    unitTag: 'Chapter 3: SQL Queries & DDL (عملي)',
    sortOrder: 3,
  },
];

const sampleKeys: Record<string, QuestionKey> = {
  q1: {
    questionId: 'q1',
    correctAnswer: 'b',
    explanation: 'حسب محاضرة Chapter 3: كلمة DISTINCT تزيل التكرار من الناتج.',
  },
  q2: {
    questionId: 'q2',
    correctAnswer: 'HAVING',
    acceptedAnswers: ['HAVING', 'having'],
    explanation: 'HAVING تفلتر المجموعات بعد GROUP BY.',
  },
  q3: {
    questionId: 'q3',
    correctAnswer: 'SELECT * FROM employee;',
    explanation: 'نستخدم SELECT * لجلب كل الأعمدة من جدول employee.',
  },
};

const sampleReviews: UnitQuickReview[] = [
  {
    unitTag: 'Chapter 3: Introduction to SQL',
    title: 'مراجعة سريعة — Chapter 3',
    summary: 'أساسيات SQL',
    bullets: ['SELECT يحتفظ بالتكرار افتراضياً'],
    traps: ['NOT unknown تظل unknown'],
  },
];

describe('ExamPdfSheet — Unsolved vs Solved A4 Export', () => {
  it('renders unsolved worksheet cleanly with student strip and ZERO answer or explanation leakage', () => {
    const html = renderToStaticMarkup(
      React.createElement(ExamPdfSheet, {
        exam: sampleExam,
        folder: sampleFolder,
        questions: sampleQuestions,
        keys: sampleKeys,
        unitReviews: sampleReviews,
        includeAnswers: false,
        includeExplanations: true,
        includeUnitReviews: true,
        preview: true,
      })
    );

    expect(html).toContain('ورقة امتحان للتدريب (بدون إجابات)');
    expect(html).toContain('الاسم:');
    expect(html).toContain('Which keyword removes duplicate rows?');
    expect(html).toContain('مساحة كتابة الكود (SQL)');
    expect(html).toContain('مراجعة سريعة — Chapter 3');
    // Must NEVER expose answers, model SQL, or explanations when includeAnswers is false
    expect(html).not.toContain('شرح الإجابة (ليه الإجابة دي صح)');
    expect(html).not.toContain('SELECT * FROM employee;');
    expect(html).not.toContain('الإجابة الصحيحة:');
    expect(html).not.toContain('ترجمة السؤال');
  });

  it('renders solved booklet with highlighted answers, model SQL, and lecture explanations (no translation button)', () => {
    const html = renderToStaticMarkup(
      React.createElement(ExamPdfSheet, {
        exam: sampleExam,
        folder: sampleFolder,
        questions: sampleQuestions,
        keys: sampleKeys,
        unitReviews: sampleReviews,
        includeAnswers: true,
        includeExplanations: true,
        includeUnitReviews: true,
        preview: true,
      })
    );

    expect(html).toContain('نسخة محلولة بالإجابات النموذجية');
    expect(html).toContain('شرح الإجابة (ليه الإجابة دي صح)');
    expect(html).toContain('تزيل التكرار من الناتج.');
    expect(html).toContain('DISTINCT');
    expect(html).toContain('HAVING');
    expect(html).toContain('الحل النموذجي (SQL)');
    expect(html).toContain('employee');
    expect(html).not.toContain('ترجمة السؤال');
  });
});
