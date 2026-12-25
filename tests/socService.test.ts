import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: null,
  turnstileSiteKey: '',
}));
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
  email: 'omar.admin@etqan.app',
};

describe('socService (clean async data layer — zero demo data)', () => {
  beforeEach(() => {
    localStorage.removeItem(SOC_STORAGE_KEY);
  });

  it('quotes text in the actual SOC download without changing stored names or summaries', async () => {
    await socService.recordEvent({
      user_id: 'stu-1', actor_name: '@طالب', action: 'exam_start', result: 'success', summary: '=1,"نص"',
    });
    const csv = await socService.buildEventsCsv({}, ADMIN_ACTOR);
    expect(csv).toContain("\"'@طالب\"");
    expect(csv).toContain("\"'=1,\"\"نص\"\"\"");
    const logged = await socService.listEvents({ action: 'exam_start' });
    expect(logged.items[0]).toMatchObject({ actor_name: '@طالب', summary: '=1,"نص"' });
  });

  it('starts completely clean with zero fake alerts, bans, or events', async () => {
    const stats = await socService.getOverviewStats();
    expect(stats.critical_open_alerts).toBe(0);
    expect(stats.open_alerts).toBe(0);
    expect(stats.failed_logins_today).toBe(0);
    expect(stats.active_bans).toBe(0);
    expect(stats.total_events).toBe(0);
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

  it('records real events and updates overview counters accurately', async () => {
    await socService.recordEvent({
      user_id: 'stu-1',
      actor_name: 'طالب حقيقي',
      action: 'login_failure',
      result: 'failure',
      summary: 'محاولة دخول فاشلة',
    });
    await socService.recordEvent({
      user_id: 'stu-1',
      actor_name: 'طالب حقيقي',
      action: 'exam_start',
      result: 'success',
      summary: 'بدء اختبار حقيقي',
    });

    const stats = await socService.getOverviewStats();
    expect(stats.total_events).toBe(2);
    expect(stats.failed_logins_today).toBe(1);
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
        target_user_id: 'stu-test-1',
        target_user_name: 'طالب اختبار',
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
    // Seed a single test-only alert fixture directly in the test storage
    const rules = await socService.listRules();
    localStorage.setItem(
      SOC_STORAGE_KEY,
      JSON.stringify({
        soc_events: [],
        soc_bans: [],
        soc_rules: rules,
        soc_alerts: [
          {
            id: 'test-alert-1',
            rule_key: 'repeated_failed_logins',
            title_ar: 'تنبيه اختبار',
            summary_ar: 'ملخص تنبيه اختباري',
            severity: 'high',
            status: 'new',
            target_user_id: 'stu-test-1',
            target_user_name: 'طالب اختبار',
            target_ip: '198.51.100.25',
            event_count: 5,
            related_event_ids: [],
            notes: '',
            what_to_do_ar: ['مراجعة السجل'],
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            resolved_by: null,
          },
        ],
      })
    );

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

    const csv = await socService.buildEventsCsv({}, ADMIN_ACTOR);
    expect(csv.startsWith('\uFEFFid,created_at,')).toBe(true);

    const exportEvents = await socService.listEvents({ action: 'data_export' });
    expect(exportEvents.total).toBeGreaterThanOrEqual(1);
  });

  it('clears events and alerts while keeping bans on events_and_alerts scope, and clears all on all scope', async () => {
    await socService.recordEvent({
      user_id: 'stu-1',
      actor_name: 'طالب',
      action: 'login_failure',
      result: 'failure',
      summary: 'حدث تجريبي',
    });
    await socService.createBan(
      {
        target_type: 'ip',
        target_ip: '198.51.100.77',
        reason: 'اختبار حظر',
        is_permanent: false,
        duration_hours: 12,
      },
      ADMIN_ACTOR
    );

    const partial = await socService.clearRecords('events_and_alerts');
    expect(partial.ok).toBe(true);
    expect(partial.data?.deleted_events).toBeGreaterThanOrEqual(2);
    expect(partial.data?.deleted_bans).toBe(0);
    expect((await socService.getOverviewStats()).total_events).toBe(0);
    expect((await socService.listBans()).length).toBe(1);

    const full = await socService.clearRecords('all');
    expect(full.ok).toBe(true);
    expect(full.data?.deleted_bans).toBe(1);
    expect((await socService.listBans()).length).toBe(0);
    expect((await socService.listRules()).length).toBe(5);
  });
});
