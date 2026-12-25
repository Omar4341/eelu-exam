import { describe, expect, it } from 'vitest';
import { buildResultsCsv } from '../src/components/admin/resultsCsv';
import { csvCell } from '../src/lib/csv';

describe('Spreadsheet exports', () => {
  it('keeps formulas inert across both CSV exports, preserving Arabic, quoting and numeric grades', () => {
    for (const text of ['=1', '+12', '-3', '@قيمة', '  =1', '\t+2', '\r\n-3', '\u200f@اسم']) {
      expect(csvCell(text)).toBe("\"'" + text + '"');
    }
    expect(csvCell(-3)).toBe('"-3"');
    expect(csvCell('عربي, "نص"\nسطر')).toBe('"عربي, ""نص""\nسطر"');
    expect(csvCell('طالب@مثال')).toBe('"طالب@مثال"');
    expect(csvCell(null)).toBe('""');
  });

  it('caps the original cell at 5000 code units before escaping and keeps Unicode characters intact', () => {
    const long = 'س'.repeat(5000);
    expect(csvCell(long.repeat(2))).toBe('"' + long + '"');
    expect(csvCell('=' + long)).toBe('"\'=' + long.slice(1) + '"');
    expect(csvCell(long.slice(1) + '📚')).toBe('"' + long.slice(1) + '"');
    expect(csvCell('"'.repeat(7000))).toBe('"'.repeat(10002));
  });

  it('protects names, email and exam title in the results file without altering grades or the BOM', () => {
    const csv = buildResultsCsv([{
      student: { fullName: '=طالب, "تجريبي"', email: '+student@example.org', academicYearId: 1 },
      exam: { title: '@اختبار' },
      attempt: { status: 'graded', score: 7.5, maxScore: 10, submittedAt: null, startedAt: '2026-01-02' },
      pct: 75,
    }]);
    expect(csv.startsWith('\uFEFFاسم الطالب,البريد الإلكتروني,')).toBe(true);
    expect(csv.split('\n')[1]).toEqual(
      `"'=طالب, ""تجريبي""","'+student@example.org","الفرقة الأولى","'@اختبار","مكتمل","7.5","10","75%","2026-01-02"`
    );
  });
});
