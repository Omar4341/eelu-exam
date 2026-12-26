import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: null,
  turnstileSiteKey: '',
}));
import {
  extractTargetAcademicYear,
  isConfirmationText,
  supportBotService,
  type SupportBotUserContext,
} from '../src/services/supportBotService';
import type { UserProfile } from '../src/types/domain';

const baseStudent: UserProfile = {
  userId: 'stu-test-1',
  fullName: 'أحمد محمود',
  email: 'ahmed@etqan.app',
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
    expect(isConfirmationText('نعم')).toBe(true);
    expect(isConfirmationText('تأكيد')).toBe(true);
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

  it('handles all 4 quick-prompt chips accurately without false keyword collisions', async () => {
    const yearChipReply = await supportBotService.ask(
      'اخترت فرقتي الدراسية بالغلط وعايز أغيّرها',
      makeCtx()
    );
    expect(yearChipReply.action?.type).toBe('select_year');
    expect(yearChipReply.sourceLabel).toBe('التصحيح التلقائي للفرقة');

    const essayChipReply = await supportBotService.ask(
      'إيه حالة تصحيح الأسئلة المقالية عندي؟',
      makeCtx()
    );
    expect(essayChipReply.sourceLabel).toBe('متابعة محاولاتك');
    expect(essayChipReply.text).toContain('ميدتيرم البرمجة الكائنية');

    const offlineChipReply = await supportBotService.ask(
      'النت فصل وأنا بحل الامتحان، إجاباتي ضاعت؟',
      makeCtx()
    );
    expect(offlineChipReply.sourceLabel).toBe('الحفظ التلقائي والاستكمال');

    const uploadChipReply = await supportBotService.ask(
      'ليه مش بيرضى يرفع الصورة في التذكرة؟',
      makeCtx()
    );
    expect(uploadChipReply.text).toContain('PNG');
    expect(uploadChipReply.text).toContain('SVG');
  });

  it('handles greetings, thanks, exam issue reports, and direct human escalation accurately', async () => {
    const greet = await supportBotService.ask('السلام عليكم', makeCtx());
    expect(greet.text).toContain('أهلاً');

    const thanks = await supportBotService.ask('شكراً تسلم', makeCtx());
    expect(thanks.text).toContain('العفو');

    const examIssue = await supportBotService.ask('في سؤال غلط في الامتحان', makeCtx());
    expect(examIssue.sourceLabel).toBe('مشكلة في سؤال أو اختبار');
    expect(examIssue.action?.type).toBe('escalate_human');

    const humanReply = await supportBotService.ask('عايز أتكلم مع عنصر بشري', makeCtx());
    expect(humanReply.action?.type).toBe('escalate_human');
  });

  it('does NOT trigger year-change flow when asking about available exams in the student year and lists folders/exams', async () => {
    const ctx: SupportBotUserContext = {
      ...makeCtx(),
      availableCatalog: [
        { folderTitle: 'electronics', folderCode: 'NEW', examTitles: ['كويز الفصل الأول', 'ميدتيرم'] },
      ],
    };
    const reply = await supportBotService.ask('اي الامتحان الي متاح ليا في الفرقه التانيه', ctx);
    expect(reply.action?.type).not.toBe('select_year');
    expect(reply.action?.type).not.toBe('confirm_auto_year_change');
    expect(reply.text).toContain('electronics');
    expect(reply.text).toContain('كويز الفصل الأول');
  });
});
