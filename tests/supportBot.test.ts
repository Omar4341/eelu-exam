import { describe, expect, it } from 'vitest';
import {
  extractTargetAcademicYear,
  supportBotService,
  type SupportBotUserContext,
} from '../src/services/supportBotService';
import type { UserProfile } from '../src/types/domain';

const baseStudent: UserProfile = {
  userId: 'stu-test-1',
  fullName: 'أحمد محمود',
  email: 'ahmed@eelu.edu.eg',
  role: 'student',
  academicYearId: 2,
  academicYearAutoChangedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function makeCtx(overrides: Partial<UserProfile> = {}): SupportBotUserContext {
  return {
    user: { ...baseStudent, ...overrides },
    pendingEssayAttempts: [{ examTitle: 'ميدتيرم البرمجة الكائنية', submittedAt: '2026-12-20T10:00:00Z' }],
    inProgressAttempts: [{ examTitle: 'كويز قواعد البيانات', answeredCount: 3 }],
  };
}

describe('supportBotService', () => {
  it('extracts the real target academic year even when both mistaken and target years are mentioned', () => {
    expect(extractTargetAcademicYear('عملت فرقة تانية بالغلط وأنا فرقة أولى', 2)).toBe(1);
    expect(extractTargetAcademicYear('اخترت فرقة 2 خطأ وعايز أحول لفرقة ٣', 2)).toBe(3);
    expect(extractTargetAcademicYear('أنا رابعة مش تانية', 2)).toBe(4);
  });

  it('proposes automatic 1-time year correction when student has not used it yet', async () => {
    const reply = await supportBotService.ask(
      'عملت أنا فرقة تانية بالغلط وأنا فرقة أولى',
      makeCtx()
    );
    expect(reply.action?.type).toBe('confirm_auto_year_change');
    if (reply.action?.type === 'confirm_auto_year_change') {
      expect(reply.action.fromYearId).toBe(2);
      expect(reply.action.toYearId).toBe(1);
      expect(reply.action.toYearName).toBe('الفرقة الأولى');
    }
  });

  it('escalates to human admin ticket when student already used the 1-time auto year change', async () => {
    const reply = await supportBotService.ask(
      'محتاج أغير فرقتي إلى الفرقة الثالثة',
      makeCtx({ academicYearAutoChangedAt: '2026-12-20T12:00:00.000Z' })
    );
    expect(reply.action?.type).toBe('escalate_human');
    if (reply.action?.type === 'escalate_human') {
      expect(reply.action.prefill.subject).toContain('الفرقة الثالثة');
    }
  });

  it('reports pending essay attempts directly to the student without leaking others data', async () => {
    const reply = await supportBotService.ask('إيه حالة تصحيح الأسئلة المقالية؟', makeCtx());
    expect(reply.text).toContain('ميدتيرم البرمجة الكائنية');
    expect(reply.sourceLabel).toBe('متابعة محاولاتك');
  });

  it('answers platform FAQ questions from local RAG chunks and supports direct human handoff', async () => {
    const faqReply = await supportBotService.ask('ليه مش بيرضى يرفع صورة SVG في التذكرة؟', makeCtx());
    expect(faqReply.text).toContain('PNG');
    expect(faqReply.text).toContain('SVG');

    const humanReply = await supportBotService.ask('عايز أتكلم مع عنصر بشري من الإدارة', makeCtx());
    expect(humanReply.action?.type).toBe('escalate_human');
  });
});
