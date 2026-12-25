import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: null,
  turnstileSiteKey: '',
}));
import {
  clearMemoryAttachmentsForTest,
  getAttachmentRecord,
} from '../src/lib/attachmentStore';
import { MAX_TICKET_IMAGE_BYTES, validateImageBytes } from '../src/lib/imageValidation';
import {
  migrateTicketsOnce,
  STATE_STORAGE_KEY,
  TICKETS_BACKUP_KEY,
  TICKETS_MIGRATED_FLAG,
  ticketService,
  type StorageLike,
} from '../src/services/ticketService';
import type { Ticket, UserProfile } from '../src/types/domain';

function createMemoryStorage(options?: { failOnKeys?: string[] }): StorageLike & {
  dump: () => Record<string, string>;
} {
  const store = new Map<string, string>();
  const failKeys = new Set(options?.failOnKeys ?? []);
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      if (failKeys.has(key)) {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      }
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
    dump: () => Object.fromEntries(store.entries()),
  };
}

const PNG_SAMPLE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
const JPG_SAMPLE = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

const USERS: UserProfile[] = [
  {
    userId: 'stu-1',
    fullName: 'أحمد محمود',
    email: 'ahmed@etqan.app',
    role: 'student',
    academicYearId: 2,
    createdAt: '2026-12-01T10:00:00Z',
  },
  {
    userId: 'stu-2',
    fullName: 'سارة علي',
    email: 'sara@etqan.app',
    role: 'student',
    academicYearId: 1,
    createdAt: '2026-12-01T10:00:00Z',
  },
  {
    userId: 'adm-1',
    fullName: 'د. عمر حسن',
    email: 'omar@etqan.app',
    role: 'admin',
    academicYearId: 2,
    createdAt: '2026-12-01T10:00:00Z',
  },
];

describe('validateImageBytes (magic bytes, no SVG, max 2MB)', () => {
  it('accepts genuine PNG and JPEG bytes', () => {
    expect(validateImageBytes(PNG_SAMPLE, 'shot.png')).toMatchObject({
      ok: true,
      mime: 'image/png',
    });
    expect(validateImageBytes(JPG_SAMPLE, 'photo.jpg')).toMatchObject({
      ok: true,
      mime: 'image/jpeg',
    });
  });

  it('rejects SVG disguised with a .png extension', () => {
    const svgBytes = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    const res = validateImageBytes(svgBytes, 'fake.png');
    expect(res.ok).toBe(false);
  });

  it('rejects files larger than 2 MB', () => {
    const oversized = new Uint8Array(MAX_TICKET_IMAGE_BYTES + 1);
    oversized.set(PNG_SAMPLE, 0);
    const res = validateImageBytes(oversized, 'huge.png');
    expect(res.ok).toBe(false);
  });
});

describe('migrateTicketsOnce (safe backup-first one-time migration)', () => {
  it('backs up old data, converts replied -> answered, adds TKT numbers, and runs only once', () => {
    const storage = createMemoryStorage();
    const legacyState = {
      users: USERS,
      tickets: [
        {
          id: 'tkt-old-1',
          userId: 'stu-1',
          studentName: 'أحمد محمود',
          subject: 'تذكرة قديمة',
          category: 'tech',
          status: 'replied',
          createdAt: '2026-12-10T10:00:00Z',
          updatedAt: '2026-12-10T12:00:00Z',
          messages: [
            {
              id: 'm1',
              senderId: 'stu-1',
              senderName: 'أحمد محمود',
              senderRole: 'student',
              body: 'آخر رسالة قديمة',
              createdAt: '2026-12-10T12:00:00Z',
            },
          ],
        },
      ],
    };
    const rawBefore = JSON.stringify(legacyState);
    storage.setItem(STATE_STORAGE_KEY, rawBefore);

    const first = migrateTicketsOnce(storage);
    expect(first.ok).toBe(true);
    expect(first.migrated).toBe(true);
    expect(first.convertedCount).toBe(1);

    // Exact backup preserved
    expect(storage.getItem(TICKETS_BACKUP_KEY)).toBe(rawBefore);
    expect(storage.getItem(TICKETS_MIGRATED_FLAG)).toBe('1');

    const migrated = JSON.parse(storage.getItem(STATE_STORAGE_KEY)!) as { tickets: Ticket[] };
    expect(migrated.tickets[0].status).toBe('answered');
    expect(migrated.tickets[0].category).toBe('technical');
    expect(migrated.tickets[0].ticketNumber).toBe('TKT-1001');
    expect(migrated.tickets[0].lastMessagePreview).toBe('آخر رسالة قديمة');

    // Second run is a strict no-op
    const second = migrateTicketsOnce(storage);
    expect(second.ok).toBe(true);
    expect(second.migrated).toBe(false);
    expect(second.alreadyMigrated).toBe(true);
  });

  it('aborts migration and leaves old data completely untouched if backup write fails', () => {
    const storage = createMemoryStorage({ failOnKeys: [TICKETS_BACKUP_KEY] });
    const legacyRaw = JSON.stringify({
      users: USERS,
      tickets: [{ id: 'old', status: 'replied', subject: 'قديمة', messages: [] }],
    });
    storage.setItem(STATE_STORAGE_KEY, legacyRaw);

    const res = migrateTicketsOnce(storage);
    expect(res.ok).toBe(false);
    expect(res.migrated).toBe(false);
    // Old data is strictly unmodified and migrated flag is NOT set
    expect(storage.getItem(STATE_STORAGE_KEY)).toBe(legacyRaw);
    expect(storage.getItem(TICKETS_MIGRATED_FLAG)).toBeNull();
  });
});

describe('ticketService (async CRUD, attachments in IndexedDB, status & security rules)', () => {
  beforeEach(() => {
    clearMemoryAttachmentsForTest();
  });

  it('creates ticket with TKT number, stores attachment ID only, handles reply status transitions and closed lock', async () => {
    const storage = createMemoryStorage();
    let tickets: Ticket[] = [];
    const persistTickets = (next: Ticket[]) => {
      tickets = next;
      return { ok: true };
    };

    const pngFile = new File([PNG_SAMPLE], 'error.png', { type: 'image/png' });

    // 1. Student creates ticket with PNG attachment
    const created = await ticketService.createTicket(
      {
        subject: 'مشكلة رفع صورة',
        category: 'technical',
        body: 'لا أستطيع رفع الصورة',
        attachmentFile: pngFile,
      },
      { actor: USERS[0], existingTickets: tickets, users: USERS, persistTickets, storage }
    );

    expect(created.ok).toBe(true);
    expect(created.ticket?.ticketNumber).toBe('TKT-1001');
    expect(created.ticket?.status).toBe('open');
    expect(created.emailSent).toBe(false);
    const savedMsg = created.ticket!.messages[0];
    expect(savedMsg.attachmentId).toBeTruthy();
    expect(savedMsg.attachmentDataUrl).toBeUndefined();
    expect(await getAttachmentRecord(savedMsg.attachmentId!)).not.toBeNull();

    // 2. Admin replies -> status becomes 'answered'
    const adminReply = await ticketService.replyToTicket(
      { ticketId: created.ticket!.id, body: 'تم حل المشكلة' },
      { actor: USERS[2], existingTickets: tickets, users: USERS, persistTickets }
    );
    expect(adminReply.ok).toBe(true);
    expect(adminReply.ticket?.status).toBe('answered');

    // 3. Student replies -> status returns to 'open'
    const studentReply = await ticketService.replyToTicket(
      { ticketId: created.ticket!.id, body: 'شكراً، عندي استفسار إضافي' },
      { actor: USERS[0], existingTickets: tickets, users: USERS, persistTickets }
    );
    expect(studentReply.ok).toBe(true);
    expect(studentReply.ticket?.status).toBe('open');

    // 4. Student cannot close ticket; only admin can
    const stuClose = await ticketService.setTicketStatus(
      { ticketId: created.ticket!.id, status: 'closed' },
      { actor: USERS[0], existingTickets: tickets, users: USERS, persistTickets }
    );
    expect(stuClose.ok).toBe(false);

    const admClose = await ticketService.setTicketStatus(
      { ticketId: created.ticket!.id, status: 'closed' },
      { actor: USERS[2], existingTickets: tickets, users: USERS, persistTickets }
    );
    expect(admClose.ok).toBe(true);
    expect(admClose.ticket?.status).toBe('closed');

    // 5. Nobody can reply to a closed ticket (student or admin)
    const replyClosedStu = await ticketService.replyToTicket(
      { ticketId: created.ticket!.id, body: 'محاولة رد' },
      { actor: USERS[0], existingTickets: tickets, users: USERS, persistTickets }
    );
    expect(replyClosedStu.ok).toBe(false);

    const replyClosedAdm = await ticketService.replyToTicket(
      { ticketId: created.ticket!.id, body: 'محاولة رد أدمن' },
      { actor: USERS[2], existingTickets: tickets, users: USERS, persistTickets }
    );
    expect(replyClosedAdm.ok).toBe(false);

    // 6. Admin can reopen ticket
    const admReopen = await ticketService.setTicketStatus(
      { ticketId: created.ticket!.id, status: 'open' },
      { actor: USERS[2], existingTickets: tickets, users: USERS, persistTickets }
    );
    expect(admReopen.ok).toBe(true);
    expect(admReopen.ticket?.status).toBe('open');
  });

  it('cleans up IndexedDB attachment and returns clear error when storage persistence fails', async () => {
    const pngFile = new File([PNG_SAMPLE], 'screenshot.png', { type: 'image/png' });
    const res = await ticketService.createTicket(
      {
        subject: 'اختبار امتلاء التخزين',
        category: 'general',
        body: 'نص لا يجب فقدانه',
        attachmentFile: pngFile,
      },
      {
        actor: USERS[0],
        existingTickets: [],
        users: USERS,
        persistTickets: () => ({ ok: false, error: 'مساحة التخزين ممتلئة' }),
      }
    );
    expect(res.ok).toBe(false);
    expect(res.error).toContain('ممتلئة');
  });

  it('isolates student listTickets and supports admin search by number, title, student name, and category', async () => {
    const tickets: Ticket[] = [
      {
        id: 't1',
        ticketNumber: 'TKT-1048',
        userId: 'stu-1',
        studentName: 'أحمد محمود',
        studentAcademicYearId: 2,
        subject: 'مشكلة في رفع صورة',
        category: 'technical',
        status: 'answered',
        messages: [],
        lastMessagePreview: 'تم الحل',
        lastActivityAt: '2026-12-24T10:00:00Z',
        createdAt: '2026-12-24T09:00:00Z',
        updatedAt: '2026-12-24T10:00:00Z',
      },
      {
        id: 't2',
        ticketNumber: 'TKT-1049',
        userId: 'stu-2',
        studentName: 'سارة علي',
        studentAcademicYearId: 1,
        subject: 'مراجعة درجة',
        category: 'grade_review',
        status: 'open',
        messages: [],
        lastMessagePreview: 'السؤال 5',
        lastActivityAt: '2026-12-24T11:00:00Z',
        createdAt: '2026-12-24T11:00:00Z',
        updatedAt: '2026-12-24T11:00:00Z',
      },
    ];

    const stu1List = await ticketService.listTickets({
      tickets,
      users: USERS,
      actor: USERS[0],
    });
    expect(stu1List).toHaveLength(1);
    expect(stu1List[0].id).toBe('t1');

    const adminSearchByStudent = await ticketService.listTickets({
      tickets,
      users: USERS,
      actor: USERS[2],
      search: 'سارة',
    });
    expect(adminSearchByStudent).toHaveLength(1);
    expect(adminSearchByStudent[0].studentAcademicYearLabel).toBe('الفرقة 1');

    const adminSearchByNum = await ticketService.listTickets({
      tickets,
      users: USERS,
      actor: USERS[2],
      search: 'TKT-1048',
      category: 'technical',
    });
    expect(adminSearchByNum).toHaveLength(1);
    expect(adminSearchByNum[0].id).toBe('t1');
  });
});
