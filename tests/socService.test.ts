import { beforeEach, describe, expect, it } from 'vitest';
import {
  sanitizeSocMetadata,
  SOC_STORAGE_KEY,
  socService,
  type SocActor,
} from '../src/services/socService';

// Lightweight localStorage polyfill for Node Vitest environment
const memoryStorage = new Map<string, string>();
const localStorageMock = {
  getItem: (k: string) => (memoryStorage.has(k) ? memoryStorage.get(k)! : null),
  setItem: (k: string, v: string) => {
    memoryStorage.set(k, String(v));
  },
  removeItem: (k: string) => {
    memoryStorage.delete(k);
  },
  clear: () => {
    memoryStorage.clear();
  },
};

Object.defineProperty(globalThis, 'localStorage', {
  value: localStorageMock,
  configurable: true,
});

const ADMIN_ACTOR: SocActor = {
  userId: 'admin-omar-1',
  fullName: 'د. عمر حسن',
  email: 'omar.admin@eelu.edu.eg',
};

describe('socService (local async data layer)', () => {
  beforeEach(() => {
    localStorage.removeItem(SOC_STORAGE_KEY);
  });

  it('starts completely clean with zero fake alerts, bans, or events', async () => {
    const stats = await socService.getOverviewStats();
    expect(stats.critical_open_alerts).toBe(0);
    expect(stats.open_alerts).toBe(0);
    expect(stats.failed_logins_today).toBe(0);
    expect(stats.active_bans).toBe(0);
    expect(stats.total_events).toBe(0);
    expect(await socService.getDemoStatus()).toBe(false);
  });

  it('strips passwords, tokens, and cookies from event metadata', () => {
    const clean = sanitizeSocMetadata({
      exam_id: 'exam-1',
      password: 'secret-password',
      access_token: 'tok_123',
      nested: { cookie: 'sid=abc', ok: true, apiKey: 'key_999' },
    });
    expect(clean).toEqual({
      exam_id: 'exam-1',
      nested: { ok: true },
    });
  });

  it('loads demo data and clears ONLY demo items while keeping real local events', async () => {
    await socService.recordEvent({
      user_id: 'stu-1',
      actor_name: 'طالب حقيقي',
      action: 'exam_start',
      result: 'success',
      summary: 'بدء اختبار حقيقي',
    });

    await socService.loadDemoData();
    expect(await socService.getDemoStatus()).toBe(true);
    const statsWithDemo = await socService.getOverviewStats();
    expect(statsWithDemo.open_alerts).toBeGreaterThan(0);
    expect(statsWithDemo.active_bans).toBeGreaterThan(0);
    expect(statsWithDemo.total_events).toBeGreaterThan(5);

    await socService.clearDemoData();
    expect(await socService.getDemoStatus()).toBe(false);
    const statsAfterClear = await socService.getOverviewStats();
    expect(statsAfterClear.open_alerts).toBe(0);
    expect(statsAfterClear.active_bans).toBe(0);
    expect(statsAfterClear.total_events).toBe(1);
  });

  it('prevents an admin from banning themselves and validates IP format', async () => {
    const selfBan = await socService.createBan(
      {
        target_type: 'user',
        target_user_id: ADMIN_ACTOR.userId,
        target_user_name: ADMIN_ACTOR.fullName,
        reason: 'اختبار',
        is_permanent: true,
      },
      ADMIN_ACTOR
    );
    expect(selfBan.ok).toBe(false);

    const badIp = await socService.createBan(
      {
        target_type: 'ip',
        target_ip: 'not-an-ip',
        reason: 'اختبار',
        is_permanent: false,
        duration_hours: 24,
      },
      ADMIN_ACTOR
    );
    expect(badIp.ok).toBe(false);

    const goodBan = await socService.createBan(
      {
        target_type: 'user',
        target_user_id: 'stu-ahmed-1',
        target_user_name: 'أحمد محمود',
        reason: 'محاولات غير مصرح بها',
        is_permanent: false,
        duration_hours: 24,
      },
      ADMIN_ACTOR
    );
    expect(goodBan.ok).toBe(true);
    expect(goodBan.data?.status).toBe('active');

    const revoked = await socService.revokeBan(goodBan.data!.id, 'تم التحقق', ADMIN_ACTOR);
    expect(revoked.ok).toBe(true);
    expect(revoked.data?.status).toBe('revoked');
  });

  it('updates alert status/notes, edits rules, and logs CSV exports', async () => {
    await socService.loadDemoData();
    const alerts = await socService.listAlerts();
    const target = alerts[0];

    const updatedAlert = await socService.updateAlert(
      target.id,
      { status: 'investigating', notes: 'جاري المراجعة مع الطالب' },
      ADMIN_ACTOR
    );
    expect(updatedAlert.ok).toBe(true);
    expect(updatedAlert.data?.status).toBe('investigating');
    expect(updatedAlert.data?.notes).toBe('جاري المراجعة مع الطالب');

    const updatedRule = await socService.updateRule(
      'repeated_failed_logins',
      { threshold: 8, window_minutes: 20, enabled: true },
      ADMIN_ACTOR
    );
    expect(updatedRule.ok).toBe(true);
    expect(updatedRule.data?.threshold).toBe(8);
    expect(updatedRule.data?.window_minutes).toBe(20);

    const csv = await socService.buildEventsCsv({}, ADMIN_ACTOR);
    expect(csv.startsWith('\uFEFFid,created_at,')).toBe(true);

    const exportEvents = await socService.listEvents({ action: 'data_export' });
    expect(exportEvents.total).toBeGreaterThanOrEqual(1);
  });
});
