import { ACADEMIC_YEARS } from '../data/academicYears';
import {
  deleteAttachment,
  getAttachmentObjectUrl,
  saveAttachment,
} from '../lib/attachmentStore';
import { isSupabaseConfigured } from '../lib/supabase';
import { fileService } from './fileService';
import { validateTicketImageFile } from '../lib/imageValidation';
import type {
  AppNotification,
  AuditLogEntry,
  Ticket,
  TicketCategory,
  TicketMessage,
  TicketStatus,
  UserProfile,
} from '../types/domain';

export const STATE_STORAGE_KEY = 'etqan_state_v2';
export const TICKETS_BACKUP_KEY = 'etqan_tickets_backup_v1';
export const TICKETS_MIGRATED_FLAG = 'etqan_tickets_migrated_v1';
export const TICKET_COUNTER_KEY = 'etqan_ticket_seq_v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface MigrationResult {
  ok: boolean;
  migrated: boolean;
  alreadyMigrated?: boolean;
  convertedCount?: number;
  error?: string;
}

export interface TicketListItem extends Ticket {
  studentAcademicYearLabel: string | null;
}

export interface ListTicketsParams {
  tickets: Ticket[];
  users: UserProfile[];
  actor: UserProfile | null;
  status?: 'all' | TicketStatus;
  category?: 'all' | TicketCategory;
  search?: string;
}

export interface CreateTicketInput {
  subject: string;
  category: TicketCategory;
  body: string;
  relatedExamId?: string;
  relatedExamTitle?: string;
  relatedAttemptId?: string;
  attachmentFile?: File | null;
}

export interface CreateTicketResult {
  ok: boolean;
  ticket?: Ticket;
  notifications?: AppNotification[];
  auditLog?: AuditLogEntry;
  emailSent?: boolean;
  error?: string;
}

export interface ReplyTicketInput {
  ticketId: string;
  body: string;
  attachmentFile?: File | null;
  closeAfterReply?: boolean;
}

export interface ReplyTicketResult {
  ok: boolean;
  ticket?: Ticket;
  notifications?: AppNotification[];
  auditLog?: AuditLogEntry;
  emailSent?: boolean;
  error?: string;
}

export interface SetTicketStatusResult {
  ok: boolean;
  ticket?: Ticket;
  notifications?: AppNotification[];
  auditLog?: AuditLogEntry;
  error?: string;
}

function getDefaultStorage(): StorageLike | null {
  if (typeof localStorage !== 'undefined') return localStorage;
  return null;
}

export function normalizeTicketCategory(raw: unknown): TicketCategory {
  if (typeof raw !== 'string') return 'general';
  const v = raw.trim().toLowerCase();
  if (v === 'technical' || v === 'tech' || v === 'bug' || v.includes('تقن')) return 'technical';
  if (v === 'grade_review' || v === 'grade' || v === 'score' || v.includes('درج')) return 'grade_review';
  if (v === 'exam_issue' || v === 'exam' || v === 'subject' || v.includes('امتحان') || v.includes('ماد')) {
    return 'exam_issue';
  }
  return 'general';
}

export function normalizeTicketStatus(raw: unknown): TicketStatus {
  if (typeof raw !== 'string') return 'open';
  const v = raw.trim().toLowerCase();
  if (v === 'replied' || v === 'answered') return 'answered';
  if (v === 'closed') return 'closed';
  return 'open';
}

export function computeLastMessageMeta(messages: TicketMessage[], fallbackIso: string): {
  lastMessagePreview: string;
  lastActivityAt: string;
} {
  if (!Array.isArray(messages) || messages.length === 0) {
    return { lastMessagePreview: '', lastActivityAt: fallbackIso };
  }
  const last = messages[messages.length - 1];
  const text = (last.body ?? '').trim();
  const preview = text || (last.attachmentId || last.attachmentDataUrl ? 'مرفق صورة' : '');
  return {
    lastMessagePreview: preview.length > 140 ? `${preview.slice(0, 140)}…` : preview,
    lastActivityAt: last.createdAt || fallbackIso,
  };
}

function parseTicketNumberSeq(num: unknown): number {
  if (typeof num !== 'string') return 0;
  const match = num.match(/^TKT-(\d+)$/i);
  return match ? Number(match[1]) : 0;
}

function getNextTicketNumber(
  existingTickets: Ticket[],
  storage: StorageLike | null = getDefaultStorage()
): { ticketNumber: string; nextSeq: number } {
  let maxSeq = 1000;
  for (const t of existingTickets) {
    maxSeq = Math.max(maxSeq, parseTicketNumberSeq(t.ticketNumber));
  }
  if (storage) {
    try {
      const storedSeq = Number(storage.getItem(TICKET_COUNTER_KEY));
      if (!Number.isNaN(storedSeq) && storedSeq > maxSeq) {
        maxSeq = storedSeq;
      }
    } catch {
      // Ignore read errors
    }
  }
  const nextSeq = maxSeq + 1;
  return { ticketNumber: `TKT-${nextSeq}`, nextSeq };
}

/**
 * Safely migrates old localStorage ticket data ONCE:
 * - Saves a full backup copy first (`etqan_tickets_backup_v1`).
 * - If saving the backup fails (e.g. QuotaExceededError), ABORTS immediately
 *   without modifying old data and without setting the migrated flag.
 * - Converts 'replied' -> 'answered', maps legacy categories, assigns TKT-1001+
 *   numbers, and backfills lastMessagePreview / lastActivityAt.
 */
export function migrateTicketsOnce(
  storage: StorageLike | null = getDefaultStorage()
): MigrationResult {
  if (!storage) {
    return { ok: true, migrated: false };
  }

  try {
    if (storage.getItem(TICKETS_MIGRATED_FLAG) === '1') {
      return { ok: true, migrated: false, alreadyMigrated: true };
    }
  } catch {
    return { ok: false, migrated: false, error: 'تعذر قراءة حالة التحديث من التخزين المحلي.' };
  }

  let rawState: string | null = null;
  try {
    rawState = storage.getItem(STATE_STORAGE_KEY);
  } catch {
    return { ok: false, migrated: false, error: 'تعذر قراءة البيانات المحفوظة من التخزين المحلي.' };
  }

  // Fresh install (no old data to convert)
  if (!rawState) {
    try {
      storage.setItem(TICKETS_MIGRATED_FLAG, '1');
    } catch {
      // Non-fatal on empty state
    }
    return { ok: true, migrated: false };
  }

  // CONDITION 1: Backup MUST succeed before touching or migrating any old data!
  try {
    storage.setItem(TICKETS_BACKUP_KEY, rawState);
  } catch {
    return {
      ok: false,
      migrated: false,
      error:
        'تعذر حفظ نسخة احتياطية من البيانات القديمة (مساحة التخزين ممتلئة). لم يتم تشغيل التحديث ولم تتغير بياناتك القديمة.',
    };
  }

  // Parse and convert safely
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawState) as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      migrated: false,
      error: 'تنسيق البيانات القديمة غير صالح. تم الاحتفاظ بنسخة احتياطية دون تعديل.',
    };
  }

  const rawTickets = Array.isArray(parsed.tickets) ? (parsed.tickets as Record<string, unknown>[]) : [];
  const rawUsers = Array.isArray(parsed.users) ? (parsed.users as UserProfile[]) : [];

  let seq = 1000;
  for (const t of rawTickets) {
    seq = Math.max(seq, parseTicketNumberSeq(t.ticketNumber));
  }

  const migratedTickets: Ticket[] = rawTickets.map((raw) => {
    const existingNum = parseTicketNumberSeq(raw.ticketNumber);
    const ticketNumber = existingNum > 0 ? `TKT-${existingNum}` : `TKT-${++seq}`;
    const messages = Array.isArray(raw.messages) ? (raw.messages as TicketMessage[]) : [];
    const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString();
    const updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : createdAt;
    const meta = computeLastMessageMeta(messages, updatedAt);
    const user = rawUsers.find((u) => u.userId === raw.userId);

    return {
      id: typeof raw.id === 'string' ? raw.id : `tkt-${seq}`,
      ticketNumber,
      userId: typeof raw.userId === 'string' ? raw.userId : '',
      studentName: typeof raw.studentName === 'string' ? raw.studentName : user?.fullName ?? 'طالب',
      studentAcademicYearId:
        typeof raw.studentAcademicYearId === 'number'
          ? raw.studentAcademicYearId
          : (user?.academicYearId ?? null),
      subject: typeof raw.subject === 'string' ? raw.subject : 'بدون عنوان',
      category: normalizeTicketCategory(raw.category),
      status: normalizeTicketStatus(raw.status),
      relatedExamId: typeof raw.relatedExamId === 'string' ? raw.relatedExamId : undefined,
      messages,
      lastMessagePreview: meta.lastMessagePreview,
      lastActivityAt: meta.lastActivityAt,
      createdAt,
      updatedAt,
    };
  });

  const nextState = {
    ...parsed,
    tickets: migratedTickets,
  };

  try {
    storage.setItem(STATE_STORAGE_KEY, JSON.stringify(nextState));
    storage.setItem(TICKET_COUNTER_KEY, String(seq));
    storage.setItem(TICKETS_MIGRATED_FLAG, '1');
  } catch {
    // Do NOT set migrated flag if saving converted data failed; backup remains intact
    return {
      ok: false,
      migrated: false,
      error:
        'مساحة التخزين ممتلئة أثناء حفظ البيانات المحدّثة. لم يتم تفعيل التحديث وما زالت النسخة الاحتياطية محفوظة.',
    };
  }

  return {
    ok: true,
    migrated: true,
    convertedCount: migratedTickets.length,
  };
}

/**
 * Ensures any in-memory Ticket object has canonical fields (useful if migration didn't run on full storage).
 */
export function normalizeTicketRecord(t: Ticket, users: UserProfile[]): Ticket {
  const user = users.find((u) => u.userId === t.userId);
  const meta = computeLastMessageMeta(t.messages, t.updatedAt || t.createdAt);
  return {
    ...t,
    ticketNumber: t.ticketNumber || 'TKT-1000',
    category: normalizeTicketCategory(t.category),
    status: normalizeTicketStatus(t.status),
    studentAcademicYearId: t.studentAcademicYearId ?? user?.academicYearId ?? null,
    lastMessagePreview: t.lastMessagePreview ?? meta.lastMessagePreview,
    lastActivityAt: t.lastActivityAt ?? meta.lastActivityAt,
  };
}

/**
 * Unified async ticketService — single swap-point for Supabase migration later.
 */
export const ticketService = {
  async migrateOnce(storage?: StorageLike): Promise<MigrationResult> {
    return migrateTicketsOnce(storage);
  },

  async listTickets(params: ListTicketsParams): Promise<TicketListItem[]> {
    const { tickets, users, actor, status = 'all', category = 'all', search = '' } = params;
    if (!actor) return [];

    const isAdmin = actor.role === 'admin';
    const q = search.trim().toLowerCase();

    return tickets
      .map((t) => normalizeTicketRecord(t, users))
      .filter((t) => isAdmin || t.userId === actor.userId)
      .filter((t) => status === 'all' || t.status === status)
      .filter((t) => category === 'all' || t.category === category)
      .filter((t) => {
        if (!q) return true;
        const matchCore =
          t.ticketNumber.toLowerCase().includes(q) ||
          t.subject.toLowerCase().includes(q) ||
          t.lastMessagePreview.toLowerCase().includes(q);
        if (matchCore) return true;
        if (isAdmin && t.studentName.toLowerCase().includes(q)) return true;
        return false;
      })
      .sort((a, b) => (b.lastActivityAt || b.updatedAt).localeCompare(a.lastActivityAt || a.updatedAt))
      .map((t) => {
        const yearObj = ACADEMIC_YEARS.find((y) => y.id === t.studentAcademicYearId);
        return {
          ...t,
          studentAcademicYearLabel: yearObj?.shortLabel ?? null,
        };
      });
  },

  async createTicket(
    input: CreateTicketInput,
    context: {
      actor: UserProfile | null;
      existingTickets: Ticket[];
      users: UserProfile[];
      persistTickets: (nextTickets: Ticket[]) => { ok: boolean; error?: string };
      storage?: StorageLike | null;
    }
  ): Promise<CreateTicketResult> {
    const { actor, existingTickets, users, persistTickets, storage = getDefaultStorage() } = context;
    if (!actor) return { ok: false, error: 'يرجى تسجيل الدخول أولاً.' };

    const subject = input.subject.trim();
    const body = input.body.trim();
    if (!subject) return { ok: false, error: 'يرجى كتابة عنوان التذكرة.' };
    if (!body) return { ok: false, error: 'يرجى كتابة تفاصيل المشكلة أو الاستفسار.' };

    const openCount = existingTickets.filter(
      (t) => t.userId === actor.userId && normalizeTicketStatus(t.status) === 'open'
    ).length;
    if (openCount >= 5) {
      return {
        ok: false,
        error: 'لديك 5 تذاكر مفتوحة بالفعل. يرجى انتظار الرد قبل فتح تذكرة جديدة.',
      };
    }

    let attachmentId: string | undefined;
    let attachmentName: string | undefined;
    let attachmentMime: 'image/png' | 'image/jpeg' | undefined;
    let attachmentSize: number | undefined;

    if (input.attachmentFile) {
      const validation = await validateTicketImageFile(input.attachmentFile);
      if (!validation.ok || !validation.mime) {
        return { ok: false, error: validation.error ?? 'الصورة غير صالحة.' };
      }
      if (isSupabaseConfigured) {
        const uploaded = await fileService.uploadFile(input.attachmentFile, {
          purpose: 'ticket_attachment',
        });
        if (!uploaded.ok || !uploaded.id) {
          return { ok: false, error: uploaded.error ?? 'تعذر رفع الصورة إلى الخادم.' };
        }
        attachmentId = uploaded.id;
        attachmentName = uploaded.originalFilename ?? input.attachmentFile.name;
        attachmentMime = validation.mime;
        attachmentSize = uploaded.sizeBytes ?? input.attachmentFile.size;
      } else {
        const saved = await saveAttachment(input.attachmentFile, {
          name: input.attachmentFile.name,
          mime: validation.mime,
          size: validation.size ?? input.attachmentFile.size,
        });
        if (!saved.ok || !saved.id) {
          return { ok: false, error: saved.error ?? 'تعذر حفظ الصورة.' };
        }
        attachmentId = saved.id;
        attachmentName = input.attachmentFile.name;
        attachmentMime = validation.mime;
        attachmentSize = validation.size ?? input.attachmentFile.size;
      }
    }

    const now = new Date().toISOString();
    const { ticketNumber, nextSeq } = getNextTicketNumber(existingTickets, storage);
    const firstMsg: TicketMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      senderId: actor.userId,
      senderName: actor.fullName,
      senderRole: actor.role,
      body,
      attachmentId,
      attachmentName,
      attachmentMime,
      attachmentSize,
      createdAt: now,
    };

    const meta = computeLastMessageMeta([firstMsg], now);
    const newTicket: Ticket = {
      id: `tkt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      ticketNumber,
      userId: actor.userId,
      studentName: actor.fullName,
      studentAcademicYearId: actor.academicYearId,
      subject,
      category: normalizeTicketCategory(input.category),
      status: 'open',
      relatedExamId: input.relatedExamId,
      relatedExamTitle: input.relatedExamTitle,
      relatedAttemptId: input.relatedAttemptId,
      messages: [firstMsg],
      lastMessagePreview: meta.lastMessagePreview,
      lastActivityAt: meta.lastActivityAt,
      createdAt: now,
      updatedAt: now,
    };

    const persisted = persistTickets([newTicket, ...existingTickets]);
    if (!persisted.ok) {
      // Roll back IndexedDB blob so we don't leak orphan images, and preserve user draft!
      if (attachmentId) await deleteAttachment(attachmentId);
      return {
        ok: false,
        error:
          persisted.error ??
          'تعذر حفظ التذكرة لأن مساحة التخزين ممتلئة. تم الاحتفاظ بنص رسالتك دون فقدانه.',
      };
    }

    if (storage) {
      try {
        storage.setItem(TICKET_COUNTER_KEY, String(nextSeq));
      } catch {
        // Non-fatal; ticketNumber is already saved on the ticket itself
      }
    }

    const adminNotifs: AppNotification[] = users
      .filter((u) => u.role === 'admin' && u.userId !== actor.userId)
      .map((adm) => ({
        id: `ntf-${Date.now()}-${adm.userId}`,
        userId: adm.userId,
        title: `تذكرة جديدة #${ticketNumber} من ${actor.fullName}`,
        body: subject,
        link: '/tickets',
        isRead: false,
        createdAt: now,
      }));

    const auditLog: AuditLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorId: actor.userId,
      actorName: actor.fullName,
      action: 'TICKET_CREATED',
      targetType: 'ticket',
      targetId: newTicket.id,
      summary: `تذكرة جديدة #${ticketNumber}: ${subject}`,
      createdAt: now,
    };

    return {
      ok: true,
      ticket: newTicket,
      notifications: adminNotifs,
      auditLog,
      emailSent: false, // In-app notifications only in localStorage mode
    };
  },

  async replyToTicket(
    input: ReplyTicketInput,
    context: {
      actor: UserProfile | null;
      existingTickets: Ticket[];
      users: UserProfile[];
      persistTickets: (nextTickets: Ticket[]) => { ok: boolean; error?: string };
    }
  ): Promise<ReplyTicketResult> {
    const { actor, existingTickets, users, persistTickets } = context;
    if (!actor) return { ok: false, error: 'يرجى تسجيل الدخول أولاً.' };

    const targetRaw = existingTickets.find((t) => t.id === input.ticketId);
    if (!targetRaw) return { ok: false, error: 'التذكرة غير موجودة.' };

    const target = normalizeTicketRecord(targetRaw, users);
    const isAdmin = actor.role === 'admin';

    if (!isAdmin && target.userId !== actor.userId) {
      return { ok: false, error: 'غير مصرّح لك بالرد على هذه التذكرة.' };
    }

    // STRICT RULE: Nobody can reply to a closed ticket
    if (target.status === 'closed') {
      return {
        ok: false,
        error: 'هذه التذكرة مغلقة ولا يمكن الرد عليها. يجب إعادة فتحها من قِبل الأدمن أولاً.',
      };
    }

    const body = input.body.trim();
    if (!body && !input.attachmentFile) {
      return { ok: false, error: 'يرجى كتابة رد أو إرفاق صورة.' };
    }

    let attachmentId: string | undefined;
    let attachmentName: string | undefined;
    let attachmentMime: 'image/png' | 'image/jpeg' | undefined;
    let attachmentSize: number | undefined;

    if (input.attachmentFile) {
      const validation = await validateTicketImageFile(input.attachmentFile);
      if (!validation.ok || !validation.mime) {
        return { ok: false, error: validation.error ?? 'الصورة غير صالحة.' };
      }
      if (isSupabaseConfigured) {
        const uploaded = await fileService.uploadFile(input.attachmentFile, {
          purpose: 'ticket_attachment',
        });
        if (!uploaded.ok || !uploaded.id) {
          return { ok: false, error: uploaded.error ?? 'تعذر رفع الصورة إلى الخادم.' };
        }
        attachmentId = uploaded.id;
        attachmentName = uploaded.originalFilename ?? input.attachmentFile.name;
        attachmentMime = validation.mime;
        attachmentSize = uploaded.sizeBytes ?? input.attachmentFile.size;
      } else {
        const saved = await saveAttachment(input.attachmentFile, {
          name: input.attachmentFile.name,
          mime: validation.mime,
          size: validation.size ?? input.attachmentFile.size,
        });
        if (!saved.ok || !saved.id) {
          return { ok: false, error: saved.error ?? 'تعذر حفظ الصورة.' };
        }
        attachmentId = saved.id;
        attachmentName = input.attachmentFile.name;
        attachmentMime = validation.mime;
        attachmentSize = validation.size ?? input.attachmentFile.size;
      }
    }

    const now = new Date().toISOString();
    const newMsg: TicketMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      senderId: actor.userId,
      senderName: actor.fullName,
      senderRole: actor.role,
      body,
      attachmentId,
      attachmentName,
      attachmentMime,
      attachmentSize,
      createdAt: now,
    };

    // Automatic status transition rules:
    // - Admin reply -> 'answered' (or 'closed' if admin explicitly requested closeAfterReply)
    // - Student reply -> 'open'
    const nextStatus: TicketStatus = isAdmin
      ? input.closeAfterReply
        ? 'closed'
        : 'answered'
      : 'open';

    const nextMessages = [...target.messages, newMsg];
    const meta = computeLastMessageMeta(nextMessages, now);
    const updatedTicket: Ticket = {
      ...target,
      status: nextStatus,
      messages: nextMessages,
      lastMessagePreview: meta.lastMessagePreview,
      lastActivityAt: meta.lastActivityAt,
      updatedAt: now,
    };

    const nextTickets = existingTickets.map((t) => (t.id === target.id ? updatedTicket : t));
    const persisted = persistTickets(nextTickets);
    if (!persisted.ok) {
      if (attachmentId) await deleteAttachment(attachmentId);
      return {
        ok: false,
        error:
          persisted.error ??
          'تعذر حفظ الرد لأن مساحة التخزين ممتلئة. تم الاحتفاظ بنص ردك دون فقدانه.',
      };
    }

    const notifications: AppNotification[] = isAdmin
      ? [
          {
            id: `ntf-${Date.now()}-${target.userId}`,
            userId: target.userId,
            title: `تم الرد على تذكرتك #${target.ticketNumber}`,
            body: `رد ${actor.fullName} على: ${target.subject}`,
            link: '/tickets',
            isRead: false,
            createdAt: now,
          },
        ]
      : users
          .filter((u) => u.role === 'admin' && u.userId !== actor.userId)
          .map((adm) => ({
            id: `ntf-${Date.now()}-${adm.userId}`,
            userId: adm.userId,
            title: `رد جديد على #${target.ticketNumber} من ${actor.fullName}`,
            body: body || 'أرفق الطالب صورة جديدة',
            link: '/tickets',
            isRead: false,
            createdAt: now,
          }));

    const auditLog: AuditLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorId: actor.userId,
      actorName: actor.fullName,
      action: isAdmin ? 'TICKET_ANSWERED' : 'TICKET_STUDENT_REPLIED',
      targetType: 'ticket',
      targetId: target.id,
      summary: `${isAdmin ? 'رد الأدمن' : 'رد الطالب'} على #${target.ticketNumber} (الحالة: ${nextStatus})`,
      createdAt: now,
    };

    return {
      ok: true,
      ticket: updatedTicket,
      notifications,
      auditLog,
      emailSent: false, // In-app notifications only in localStorage mode
    };
  },

  async setTicketStatus(
    input: { ticketId: string; status: 'open' | 'closed' },
    context: {
      actor: UserProfile | null;
      existingTickets: Ticket[];
      users: UserProfile[];
      persistTickets: (nextTickets: Ticket[]) => { ok: boolean; error?: string };
    }
  ): Promise<SetTicketStatusResult> {
    const { actor, existingTickets, users, persistTickets } = context;
    if (!actor || actor.role !== 'admin') {
      return { ok: false, error: 'فقط الأدمن يملك صلاحية إغلاق أو إعادة فتح التذاكر.' };
    }

    const targetRaw = existingTickets.find((t) => t.id === input.ticketId);
    if (!targetRaw) return { ok: false, error: 'التذكرة غير موجودة.' };

    const target = normalizeTicketRecord(targetRaw, users);
    const now = new Date().toISOString();
    const updatedTicket: Ticket = {
      ...target,
      status: input.status,
      updatedAt: now,
    };

    const nextTickets = existingTickets.map((t) => (t.id === target.id ? updatedTicket : t));
    const persisted = persistTickets(nextTickets);
    if (!persisted.ok) {
      return {
        ok: false,
        error: persisted.error ?? 'تعذر تحديث حالة التذكرة بسبب امتلاء مساحة التخزين.',
      };
    }

    const notifications: AppNotification[] = [
      {
        id: `ntf-${Date.now()}-${target.userId}`,
        userId: target.userId,
        title:
          input.status === 'closed'
            ? `تم إغلاق تذكرتك #${target.ticketNumber}`
            : `تمت إعادة فتح تذكرتك #${target.ticketNumber}`,
        body: target.subject,
        link: '/tickets',
        isRead: false,
        createdAt: now,
      },
    ];

    const auditLog: AuditLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorId: actor.userId,
      actorName: actor.fullName,
      action: input.status === 'closed' ? 'TICKET_CLOSED' : 'TICKET_REOPENED',
      targetType: 'ticket',
      targetId: target.id,
      summary: `${input.status === 'closed' ? 'إغلاق' : 'إعادة فتح'} التذكرة #${target.ticketNumber}`,
      createdAt: now,
    };

    return {
      ok: true,
      ticket: updatedTicket,
      notifications,
      auditLog,
    };
  },

  async getAttachmentUrl(attachmentId: string): Promise<string | null> {
    return getAttachmentObjectUrl(attachmentId);
  },
};
