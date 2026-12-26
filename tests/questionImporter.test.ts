import { describe, expect, it } from 'vitest';
import {
  computeQuestionFingerprint,
  parseJsonLenient,
  parseQuestionImport,
} from '../src/lib/questionImporter';
import type { StudentQuestion } from '../src/types/domain';

describe('questionImporter (adapted from quiz-engine for all 6 Etqan types)', () => {
  it('repairs comments, trailing commas, markdown fences, and salvages truncated JSON', () => {
    const broken = `\`\`\`json
    [
      // single line comment
      {
        "السؤال": "ما هي لغة تطوير React؟",
        "الاختيارات": ["A) Python", "B) TypeScript / JavaScript", "C) C++"],
        "الإجابة الصحيحة": "B",
      },
      {
        "question": "Incomplete truncated object...
    `;

    const res = parseJsonLenient(broken);
    expect(res.ok).toBe(true);
    expect(Array.isArray(res.value)).toBe(true);
    expect((res.value as unknown[]).length).toBe(1);
    expect(res.notes.some((n) => n.includes('إنقاذ'))).toBe(true);
  });

  it('parses all 6 Etqan question types including matching, mathLatex, and Arabic aliases', async () => {
    const payload = JSON.stringify({
      'الوحدة الأولى': [
        {
          السؤال: 'ما ناتج المشتقة؟',
          المعادلة: '\\frac{d}{dx}(x^2) = 2x',
          الاختيارات: ['x', '2x', 'x^2'],
          الإجابة: '2x',
          الشرح: 'تطبيق قاعدة القوة',
          الدرجة: 2,
        },
        {
          question: 'Choose two OOP principles:',
          options: ['Encapsulation', 'Compilation', 'Polymorphism', 'Linking'],
          answer: 'A, C',
        },
        {
          question: 'في Java يمكن الوراثة من أكثر من كلاس في نفس الوقت',
          answer: 'خطأ',
        },
        {
          type: 'fill_blank',
          question: 'الكلمة المفتاحية للوراثة في Java هي ____',
          acceptedAnswers: ['extends', 'EXTENDS'],
        },
        {
          question: 'صل كل مصطلح بتعريفه الصحيح',
          pairs: [
            { left: 'Encapsulation', right: 'إخفاء التفاصيل الداخلية' },
            { left: 'Inheritance', right: 'إعادة استخدام الخصائص' },
          ],
        },
        {
          type: 'essay',
          question: 'اشرح الفرق بين Abstract Class و Interface',
          answer: 'الـ Interface يحدد عقداً سلوكياً بينما Abstract Class يمكن أن يحوي حالة مشتركة',
          points: 5,
        },
      ],
    });

    const parsed = await parseQuestionImport(payload, { defaultUnitTag: 'افتراضي' });
    expect(parsed.format).toBe('json');
    expect(parsed.summary.total).toBe(6);
    expect(parsed.summary.ready).toBe(6);
    expect(parsed.summary.invalid).toBe(0);

    expect(parsed.items[0].question.questionType).toBe('single_choice');
    expect(parsed.items[0].question.mathLatex).toBe('\\frac{d}{dx}(x^2) = 2x');
    expect(parsed.items[0].question.unitTag).toBe('الوحدة الأولى');
    expect(parsed.items[0].key.correctAnswer).toBe('b');

    expect(parsed.items[1].question.questionType).toBe('multiple_choice');
    expect(parsed.items[1].key.correctAnswer).toEqual(['a', 'c']);

    expect(parsed.items[2].question.questionType).toBe('true_false');
    expect(parsed.items[2].key.correctAnswer).toBe(false);

    expect(parsed.items[3].question.questionType).toBe('fill_blank');
    expect(parsed.items[3].key.acceptedAnswers).toEqual(['extends', 'EXTENDS']);

    expect(parsed.items[4].question.questionType).toBe('matching');
    expect(parsed.items[4].question.matchingLeft).toHaveLength(2);
    expect(parsed.items[4].key.correctAnswer).toEqual({ l1: 'r1', l2: 'r2' });

    expect(parsed.items[5].question.questionType).toBe('essay');
    expect(parsed.items[5].question.rawPoints).toBe(5);
  });

  it('parses structured plain text with [[PAGE n]] markers and matching arrows', async () => {
    const text = `
[[PAGE 4]]
1. What does SQL stand for?
A) Structured Query Language
B) Simple Queue List
Answer: A
Explanation: SQL queries relational databases.

2. صل المصطلح بالمقابل:
Primary Key -> مفتاح أساسي فريد
Foreign Key -> مفتاح خارجي للربط
    `;

    const parsed = await parseQuestionImport(text, { defaultUnitTag: 'قواعد البيانات' });
    expect(parsed.format).toBe('text');
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0].sourcePage).toBe(4);
    expect(parsed.items[0].key.correctAnswer).toBe('a');
    expect(parsed.items[1].question.questionType).toBe('matching');
    expect(parsed.items[1].question.matchingLeft).toHaveLength(2);
  });

  it('deduplicates inside the batch and flags questions already existing in the target exam via SHA-256 fingerprint', async () => {
    const existing: StudentQuestion[] = [
      {
        id: 'q-existing-1',
        examId: 'ex-1',
        questionType: 'single_choice',
        prompt: 'ما هي تعقيدية البحث الثنائي؟',
        options: [
          { id: 'a', text: 'O(n)' },
          { id: 'b', text: 'O(log n)' },
        ],
        rawPoints: 1,
        sortOrder: 1,
      },
    ];

    const input = JSON.stringify([
      {
        question: 'ما هي تعقيدية البحث الثنائي؟',
        options: ['O(log n)', 'O(n)'], // different order, same fingerprint!
        answer: 'O(log n)',
      },
      {
        question: 'ما هي تعقيدية البحث الثنائي؟',
        options: ['O(n)', 'O(log n)'], // duplicate inside same file
        answer: 'O(log n)',
      },
    ]);

    const parsed = await parseQuestionImport(input, { existingQuestions: existing });
    expect(parsed.summary.duplicatesInInput).toBe(1);
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0].isDuplicateInExam).toBe(true);

    const fpExisting = await computeQuestionFingerprint(existing[0]);
    expect(parsed.items[0].fingerprint).toBe(fpExisting);
  });

  it('classifies multi-section Networks exam PDF structures accurately (MCQ, a/b True-False, AI-graded Essays, unitTag preservation, and cross-exam dedup)', async () => {
    const aiExtractedSample = JSON.stringify({
      questions: [
        {
          questionType: 'single_choice',
          prompt: "The amount of time required to push (that is, transmit) all of the packet's bits into the link.",
          options: ['Transmission delay', 'Propagation delay', 'Queuing delay'],
          correctAnswer: 'A',
          unitTag: 'Mid 2021-2022',
        },
        {
          // Even if raw output includes True/False options as a/b, importer normalizes to true_false
          questionType: 'single_choice',
          prompt: 'To connect network devices in same LAN, you need a router',
          options: ['a) True', 'b) False'],
          correctAnswer: 'b',
          explanation: 'الصحيح: Switch',
          unitTag: 'Quiz-1 C-D',
        },
        {
          questionType: 'essay',
          prompt: 'Number of needed subnets 10, Network Address 192.168.1.0 (Address class, Default subnet mask, Custom subnet mask, Total subnets, Total hosts, Usable addresses)',
          gradingInstructions: 'Address class: Class C; Default subnet mask: 255.255.255.0; Custom subnet mask: 255.255.255.240; Total subnets: 16; Total hosts: 16; Usable addresses: 14',
          aiGradingEnabled: true,
          unitTag: 'offline Quiz-1',
        },
        {
          // Duplicate of Mid 2021-2022 Q1 appearing again in Mid 2024-2025
          questionType: 'single_choice',
          prompt: "The amount of time required to push (that is, transmit) all of the packet's bits into the link.",
          options: ['Transmission delay', 'Propagation delay', 'Queuing delay'],
          correctAnswer: 'Transmission delay',
          unitTag: 'Mid 2024-2025',
        },
      ],
    });

    const parsed = await parseQuestionImport(aiExtractedSample, { defaultUnitTag: 'الوحدة الأولى' });
    expect(parsed.summary.invalid).toBe(0);
    expect(parsed.summary.ready).toBe(3);
    expect(parsed.summary.duplicatesInInput).toBe(1);

    expect(parsed.items[0].question.questionType).toBe('single_choice');
    expect(parsed.items[0].question.unitTag).toBe('Mid 2021-2022');
    expect(parsed.items[0].key.correctAnswer).toBe('a');

    expect(parsed.items[1].question.questionType).toBe('true_false');
    expect(parsed.items[1].question.unitTag).toBe('Quiz-1 C-D');
    expect(parsed.items[1].key.correctAnswer).toBe(false);
    expect(parsed.items[1].key.explanation).toBe('الصحيح: Switch');

    expect(parsed.items[2].question.questionType).toBe('essay');
    expect(parsed.items[2].question.unitTag).toBe('offline Quiz-1');
    expect(parsed.items[2].question.aiGradingEnabled).toBe(true);
    expect(parsed.items[2].key.gradingInstructions).toContain('255.255.255.240');

    // When keepInFileDuplicates is true, in-file duplicates stay visible & tagged so admin decides
    const parsedWithDups = await parseQuestionImport(aiExtractedSample, {
      keepInFileDuplicates: true,
    });
    expect(parsedWithDups.items).toHaveLength(4);
    expect(parsedWithDups.summary.duplicatesInInput).toBe(1);
    expect(parsedWithDups.items[3].isDuplicateInInput).toBe(true);
    expect(parsedWithDups.items[3].duplicateOfIndex).toBe(0);
    expect(parsedWithDups.items[3].duplicateOfUnitTag).toBe('Mid 2021-2022');
    expect(parsedWithDups.items[3].question.unitTag).toBe('Mid 2024-2025');
  });
});
