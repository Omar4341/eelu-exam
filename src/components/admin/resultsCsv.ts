import { ACADEMIC_YEARS } from '../../data/academicYears';
import { csvCell } from '../../lib/csv';
import type { Attempt, Exam, UserProfile } from '../../types/domain';

interface ResultRow {
  attempt: Pick<Attempt, 'status' | 'score' | 'maxScore' | 'submittedAt' | 'startedAt'>;
  student?: Pick<UserProfile, 'academicYearId' | 'fullName' | 'email'>;
  exam?: Pick<Exam, 'title'>;
  pct: number | null;
}

export function buildResultsCsv(completedAttempts: ResultRow[]): string {
  const headers = [
    'اسم الطالب',
    'البريد الإلكتروني',
    'السنة الدراسية',
    'الاختبار',
    'الحالة',
    'الدرجة',
    'الدرجة الكلية',
    'النسبة %',
    'التاريخ',
  ];
  const rows = completedAttempts.map(({ attempt, student, exam, pct }) => {
    const yr = ACADEMIC_YEARS.find((y) => y.id === student?.academicYearId)?.nameAr ?? '—';
    return [
      student?.fullName ?? 'طالب',
      student?.email ?? '',
      yr,
      exam?.title ?? 'اختبار',
      attempt.status === 'graded'
        ? 'مكتمل'
        : attempt.status === 'submitted'
          ? 'بانتظار المقالي'
          : 'مُنهى',
      attempt.score ?? '',
      attempt.maxScore,
      pct !== null ? `${pct}%` : '',
      attempt.submittedAt ?? attempt.startedAt,
    ]
      .map(csvCell)
      .join(',');
  });
  return '\uFEFF' + [headers.join(','), ...rows].join('\n');
}
