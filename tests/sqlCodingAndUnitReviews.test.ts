import { describe, expect, it } from 'vitest';
import {
  extractSchemaFromText,
  formatSqlCode,
  getSqlSuggestions,
  tokenizeSql,
} from '../src/lib/sqlAssistant';
import { gradeAttempt, autoGradeQuestionRaw, defaultEmptyPayload } from '../src/lib/grading';
import { isQuestionAnswered, parseDraftPayload } from '../src/lib/examPayload';
import { normalizeUnitReviews, mapStudyGuideRow } from '../src/services/studyGuideService';
import { parseQuestionImport } from '../src/lib/questionImporter';
import type { Attempt, Exam, QuestionKey, StudentQuestion } from '../src/types/domain';

describe('SSMS SQL Assistant (extractSchema, IntelliSense, Formatter, Tokenizer)', () => {
  it('extracts tables and columns from relational notation and DDL prose', () => {
    const relationalPrompt = [
      'Consider the employee database:',
      'employee (ID, person_name, street, city)',
      'works (ID, company_name, salary)',
      'company (company_name, city)',
    ].join('\n');

    const relSchema = extractSchemaFromText(relationalPrompt);
    expect(relSchema.tables.map((t) => t.name)).toEqual(['employee', 'works', 'company']);
    expect(relSchema.tables[0].columns).toEqual(['ID', 'person_name', 'street', 'city']);
    expect(relSchema.tables[1].columns).toEqual(['ID', 'company_name', 'salary']);

    const ddlPrompt = [
      'Create the department table:',
      '- dept_name : Variable-length string up to 20 characters',
      '- building : Variable-length string up to 15 characters',
      '- budget : Fixed-point number with 12 digits and 2 decimals',
    ].join('\n');

    const ddlSchema = extractSchemaFromText(ddlPrompt);
    expect(ddlSchema.tables).toHaveLength(1);
    expect(ddlSchema.tables[0].name).toBe('department');
    expect(ddlSchema.tables[0].columns).toEqual(['dept_name', 'building', 'budget']);
  });

  it('provides context-aware IntelliSense (tables after FROM, columns on table/alias dot)', () => {
    const schema = extractSchemaFromText(
      'employee (ID, person_name, street, city)\nworks (ID, company_name, salary)'
    );

    // After FROM -> tables rank at the very top
    const fromCode = 'SELECT * FROM ';
    const fromCtx = getSqlSuggestions(fromCode, fromCode.length, schema);
    expect(fromCtx.suggestions[0].kind).toBe('table');
    expect(fromCtx.suggestions.slice(0, 2).map((s) => s.label)).toEqual(['employee', 'works']);

    // Alias dot completion: `e.` resolves to `employee` columns
    const aliasCode = 'SELECT e.per FROM employee e JOIN works w ON e.ID = w.ID';
    const cursorAfterPer = aliasCode.indexOf('e.per') + 'e.per'.length;
    const dotCtx = getSqlSuggestions(aliasCode, cursorAfterPer, schema);
    expect(dotCtx.prefix).toBe('per');
    expect(dotCtx.suggestions.map((s) => s.label)).toEqual(['person_name']);

    // Direct table dot completion: `works.` lists all columns of works
    const directCode = 'SELECT works.';
    const directCtx = getSqlSuggestions(directCode, directCode.length, schema);
    expect(directCtx.suggestions.map((s) => s.label)).toEqual(['ID', 'company_name', 'salary']);
  });

  it('formats SQL keywords cleanly while preserving quoted literals and breaking CREATE TABLE', () => {
    const raw =
      "select e.ID, e.person_name from employee e join works w on e.ID = w.ID where w.company_name = 'First Bank Corporation' group by e.ID, e.person_name";
    const formatted = formatSqlCode(raw);
    expect(formatted).toContain('SELECT e.ID, e.person_name');
    expect(formatted).toContain('\nFROM employee e');
    expect(formatted).toContain("\nWHERE w.company_name = 'First Bank Corporation'");
    expect(formatted).toContain('\nGROUP BY e.ID, e.person_name');

    const ddl =
      'create table department (dept_name varchar(20), budget numeric(12,2), primary key (dept_name));';
    const formattedDdl = formatSqlCode(ddl);
    expect(formattedDdl).toBe(
      'CREATE TABLE department (\n    dept_name VARCHAR(20),\n    budget NUMERIC(12,2),\n    PRIMARY KEY (dept_name)\n);'
    );
  });

  it('tokenizes SQL keywords, functions, types, strings, numbers, and comments', () => {
    const tokens = tokenizeSql(
      "-- comment\nSELECT AVG(salary), CAST(100 AS NUMERIC(8,2)) FROM works WHERE company_name = 'BankA'"
    );
    expect(tokens.some((t) => t.kind === 'comment' && t.text === '-- comment')).toBe(true);
    expect(tokens.some((t) => t.kind === 'keyword' && t.text === 'SELECT')).toBe(true);
    expect(tokens.some((t) => t.kind === 'function' && t.text === 'AVG')).toBe(true);
    expect(tokens.some((t) => t.kind === 'type' && t.text === 'NUMERIC')).toBe(true);
    expect(tokens.some((t) => t.kind === 'number' && t.text === '100')).toBe(true);
    expect(tokens.some((t) => t.kind === 'string' && t.text === "'BankA'")).toBe(true);
  });
});

describe('Coding Question Grading, Payloads & In-Exam Unit Reviews', () => {
  it('excludes ungraded coding questions from totalPoints and supports 100% coding exams (maxScore = 0)', () => {
    const mixedExam: Exam = {
      id: 'ex-mix',
      folderId: 'fld-db',
      title: 'Mixed SQL Quiz',
      description: '',
      durationMinutes: 45,
      totalPoints: 20,
      equalWeight: true,
      maxAttempts: 5,
      reviewPolicy: 'after_submit',
      isPublished: true,
      currentVersionId: 'v-mix',
      createdAt: '2026-12-31T00:00:00Z',
    };

    const questions: StudentQuestion[] = [
      {
        id: 'q-mcq-1',
        examId: 'ex-mix',
        questionType: 'single_choice',
        prompt: 'What removes duplicates?',
        options: [
          { id: 'a', text: 'DISTINCT' },
          { id: 'b', text: 'ALL' },
        ],
        rawPoints: 1,
        sortOrder: 1,
      },
      {
        id: 'q-mcq-2',
        examId: 'ex-mix',
        questionType: 'single_choice',
        prompt: 'What filters groups?',
        options: [
          { id: 'a', text: 'WHERE' },
          { id: 'b', text: 'HAVING' },
        ],
        rawPoints: 1,
        sortOrder: 2,
      },
      {
        id: 'q-sql-1',
        examId: 'ex-mix',
        questionType: 'coding',
        prompt: 'Write SELECT query',
        codeLanguage: 'sql',
        rawPoints: 0,
        sortOrder: 3,
      },
    ];

    const keys: Record<string, QuestionKey> = {
      'q-mcq-1': { questionId: 'q-mcq-1', correctAnswer: 'a' },
      'q-mcq-2': { questionId: 'q-mcq-2', correctAnswer: 'b' },
      'q-sql-1': { questionId: 'q-sql-1', correctAnswer: 'SELECT * FROM employee;' },
    };

    const attempt: Attempt = {
      id: 'att-mix',
      examId: 'ex-mix',
      examVersionId: 'v-mix',
      userId: 'u-1',
      attemptNumber: 1,
      questionOrder: ['q-mcq-1', 'q-mcq-2', 'q-sql-1'],
      status: 'submitted',
      startedAt: '2026-12-31T10:00:00Z',
      endsAt: null,
      submittedAt: '2026-12-31T10:15:00Z',
      score: null,
      maxScore: 20,
      needsManualGrading: false,
      lastSyncedAt: '2026-12-31T10:15:00Z',
      answers: {
        'q-mcq-1': {
          questionId: 'q-mcq-1',
          payload: { type: 'single_choice', optionId: 'a' },
          clientSeq: 1,
          updatedAt: '2026-12-31T10:05:00Z',
        },
        'q-mcq-2': {
          questionId: 'q-mcq-2',
          payload: { type: 'single_choice', optionId: 'a' },
          clientSeq: 2,
          updatedAt: '2026-12-31T10:06:00Z',
        },
        'q-sql-1': {
          questionId: 'q-sql-1',
          payload: { type: 'coding', code: 'SELECT * FROM employee;' },
          clientSeq: 3,
          updatedAt: '2026-12-31T10:10:00Z',
        },
      },
    };

    const graded = gradeAttempt(mixedExam, questions, keys, attempt, '2026-12-31T10:15:00Z');
    // 2 graded MCQs share 20 totalPoints equally (10 each); coding gets 0 and never triggers manual grading
    expect(graded.score).toBe(10);
    expect(graded.maxScore).toBe(20);
    expect(graded.needsManualGrading).toBe(false);
    expect(graded.answers['q-sql-1'].weightedScore).toBe(0);
    expect(autoGradeQuestionRaw(questions[2], keys['q-sql-1'], attempt.answers['q-sql-1'])).toBe(0);

    // 100% coding practice exam -> maxScore = 0, score = 0, needsManualGrading = false
    const codingOnlyExam: Exam = { ...mixedExam, id: 'ex-code', totalPoints: 0 };
    const codingOnlyAttempt: Attempt = {
      ...attempt,
      examId: 'ex-code',
      questionOrder: ['q-sql-1'],
      maxScore: 0,
      answers: { 'q-sql-1': attempt.answers['q-sql-1'] },
    };
    const codingOnlyResult = gradeAttempt(
      codingOnlyExam,
      [questions[2]],
      { 'q-sql-1': keys['q-sql-1'] },
      codingOnlyAttempt,
      '2026-12-31T10:15:00Z'
    );
    expect(codingOnlyResult.score).toBe(0);
    expect(codingOnlyResult.maxScore).toBe(0);
    expect(codingOnlyResult.needsManualGrading).toBe(false);
  });

  it('handles coding draft payloads, empty defaults, answered check, and importer', async () => {
    expect(defaultEmptyPayload('coding')).toEqual({ type: 'coding', code: '' });
    expect(isQuestionAnswered({ type: 'coding', code: '   ' })).toBe(false);
    expect(isQuestionAnswered({ type: 'coding', code: 'SELECT 1;' })).toBe(true);
    expect(parseDraftPayload({ type: 'coding', code: 'SELECT 1;' }, 'coding')).toEqual({
      type: 'coding',
      code: 'SELECT 1;',
    });
    expect(parseDraftPayload({ type: 'essay', text: 'wrong' }, 'coding')).toBeNull();

    const imported = await parseQuestionImport(
      JSON.stringify([
        {
          questionType: 'coding',
          prompt: 'Create table works',
          codeLanguage: 'sql',
          correctAnswer: 'CREATE TABLE works (ID CHAR(5));',
          unitTag: 'Chapter 3: SQL Queries & DDL (عملي)',
        },
      ])
    );
    expect(imported.summary.invalid).toBe(0);
    expect(imported.items).toHaveLength(1);
    expect(imported.items[0].question.questionType).toBe('coding');
    expect(imported.items[0].question.rawPoints).toBe(0);
    expect(imported.items[0].question.codeLanguage).toBe('sql');
    expect(imported.items[0].key.correctAnswer).toBe('CREATE TABLE works (ID CHAR(5));');
  });

  it('normalizes and maps in-exam per-chapter unitReviews cleanly', () => {
    const reviews = normalizeUnitReviews([
      {
        unit_tag: 'Chapter 3: Introduction to SQL',
        title: 'مراجعة سريعة — Chapter 3',
        summary: 'أساسيات SQL',
        bullets: ['SELECT يحتفظ بالتكرار', 'DISTINCT يحذف التكرار'],
        sql_syntax: 'SELECT DISTINCT dept_name FROM instructor;',
        traps: ['NOT unknown تظل unknown'],
      },
    ]);
    expect(reviews).toHaveLength(1);
    expect(reviews[0].unitTag).toBe('Chapter 3: Introduction to SQL');
    expect(reviews[0].bullets).toHaveLength(2);
    expect(reviews[0].sqlSyntax).toContain('SELECT DISTINCT');
    expect(reviews[0].traps).toEqual(['NOT unknown تظل unknown']);

    const mapped = mapStudyGuideRow({
      exam_id: 'ex-1',
      title: 'Guide',
      subtitle: '',
      overview: '',
      definitions: [],
      key_points: [],
      unit_reviews: reviews,
      is_published: true,
      allow_guest: false,
    });
    expect(mapped.unitReviews).toHaveLength(1);
    expect(mapped.unitReviews?.[0].unitTag).toBe('Chapter 3: Introduction to SQL');
  });
});
