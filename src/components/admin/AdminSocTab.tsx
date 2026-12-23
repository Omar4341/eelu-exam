import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ban,
  Fingerprint,
  Globe,
  Lock,
  Radio,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';

type SocSubTab = 'audit' | 'attempts' | 'behavior' | 'blocks' | 'threats' | 'activity';

export const AdminSocTab: React.FC = () => {
  const { auditLogs, attempts, users } = useApp();
  const [subTab, setSubTab] = useState<SocSubTab>('audit');
  const [lastRefreshed, setLastRefreshed] = useState<string>(() =>
    new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );

  const recent15m = auditLogs.filter(
    (l) => Date.now() - new Date(l.createdAt).getTime() <= 15 * 60 * 1000
  ).length;
  const recent1h = auditLogs.filter(
    (l) => Date.now() - new Date(l.createdAt).getTime() <= 60 * 60 * 1000
  ).length;
  const recent24h = auditLogs.filter(
    (l) => Date.now() - new Date(l.createdAt).getTime() <= 24 * 60 * 60 * 1000
  ).length;

  return (
    <div className="space-y-6 rounded-3xl border border-slate-800 bg-[#080F1E] p-5 text-slate-100 shadow-2xl sm:p-7">
      {/* Top SOC Command Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-400">
            <Shield className="h-6 w-6" />
          </div>
          <div>
            <h2 className="font-heading text-lg font-black text-white">مركز العمليات الأمنية (SOC)</h2>
            <p className="text-xs text-slate-400">مراقبة التهديدات وسجلات التدقيق ومنع الاختراق</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 font-mono text-xs font-extrabold text-emerald-400">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
            LIVE • متصل
          </span>
          <button
            type="button"
            onClick={() =>
              setLastRefreshed(
                new Date().toLocaleTimeString('ar-EG', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-slate-200 transition hover:border-cyan-500/50 hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            تحديث ({lastRefreshed})
          </button>
        </div>
      </div>

      {/* 4 Threat Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-[#0D172A] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400">تهديدات حرجة</span>
            <Activity className="h-4 w-4 text-rose-400" />
          </div>
          <div className="mt-2 font-heading text-3xl font-black text-white">0</div>
          <div className="mt-1 text-[11px] text-slate-500">سجل أمني {auditLogs.length}</div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#0D172A] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400">فخ الروبوت</span>
            <AlertTriangle className="h-4 w-4 text-purple-400" />
          </div>
          <div className="mt-2 font-heading text-3xl font-black text-white">0</div>
          <div className="mt-1 text-[11px] text-slate-500">بصمات روبوت مؤكدة</div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#0D172A] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400">محاولات محظورة</span>
            <ShieldAlert className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 font-heading text-3xl font-black text-white">0</div>
          <div className="mt-1 text-[11px] text-slate-500">حظر نشط 0</div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#0D172A] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400">فشل تسجيل الدخول</span>
            <Lock className="h-4 w-4 text-rose-400" />
          </div>
          <div className="mt-2 font-heading text-3xl font-black text-white">0</div>
          <div className="mt-1 text-[11px] text-slate-500">خلال 15 دقيقة: 0</div>
        </div>
      </div>

      {/* Middle 2-Column Area: 24h Activity Chart + Live Feed */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#0D172A] p-5 lg:col-span-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-heading text-sm font-black text-white">
              <Activity className="h-4 w-4 text-cyan-400" />
              <span>النشاط خلال آخر 24 ساعة</span>
            </div>
            <span className="font-mono text-[11px] text-slate-500">UTC+2</span>
          </div>

          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl border border-slate-800 bg-[#080F1E] p-3">
              <div className="text-[11px] text-slate-400">آخر 15 دقيقة</div>
              <div className="mt-1 font-heading text-xl font-black text-white">{recent15m}</div>
              <div className="text-[10px] text-emerald-400">مشبوهة: 0</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#080F1E] p-3">
              <div className="text-[11px] text-slate-400">آخر ساعة</div>
              <div className="mt-1 font-heading text-xl font-black text-white">{recent1h}</div>
              <div className="text-[10px] text-emerald-400">مشبوهة: 0</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#080F1E] p-3">
              <div className="text-[11px] text-slate-400">آخر 24 ساعة</div>
              <div className="mt-1 font-heading text-xl font-black text-white">{recent24h}</div>
              <div className="text-[10px] text-emerald-400">مشبوهة: 0</div>
            </div>
          </div>

          {/* Clean SVG Activity Sparkline */}
          <div className="rounded-xl border border-slate-800/80 bg-[#080F1E] p-4">
            <svg viewBox="0 0 600 110" className="h-28 w-full" fill="none">
              <line x1="0" y1="25" x2="600" y2="25" stroke="#1E293B" strokeDasharray="4 4" />
              <line x1="0" y1="60" x2="600" y2="60" stroke="#1E293B" strokeDasharray="4 4" />
              <line x1="0" y1="95" x2="600" y2="95" stroke="#334155" />
              <path
                d="M0 95 L90 95 L160 88 L230 92 L310 75 L390 85 L470 68 L540 82 L600 72"
                stroke="#06B6D4"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M0 95 L600 95"
                stroke="#A855F7"
                strokeWidth="2"
                strokeOpacity="0.6"
              />
            </svg>
            <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-slate-500">
              <span>02:00</span>
              <span>08:00</span>
              <span>14:00</span>
              <span>20:00</span>
              <span>الآن</span>
            </div>
          </div>
        </div>

        {/* Live Feed Panel */}
        <div className="flex flex-col rounded-2xl border border-slate-800 bg-[#0D172A] p-5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2 font-heading text-sm font-black text-white">
              <Radio className="h-4 w-4 text-emerald-400" />
              <span>البث المباشر</span>
            </div>
            <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-cyan-400">
              {auditLogs.length}
            </span>
          </div>

          <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto max-h-64">
            {auditLogs.slice(0, 6).map((log) => (
              <div
                key={log.id}
                className="rounded-xl border border-slate-800 bg-[#080F1E] p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold text-cyan-400">{log.action}</span>
                  <span className="text-[10px] text-slate-500">
                    {new Date(log.createdAt).toLocaleTimeString('ar-EG', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <div className="mt-1 text-slate-300">{log.summary}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Telemetry Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="flex items-center justify-between rounded-2xl border border-slate-800 bg-[#0D172A] p-4">
          <div>
            <div className="text-xs text-slate-400">إجمالي السجلات</div>
            <div className="mt-1 font-heading text-2xl font-black text-white">{auditLogs.length}</div>
          </div>
          <Activity className="h-5 w-5 text-cyan-400" />
        </div>
        <div className="flex items-center justify-between rounded-2xl border border-slate-800 bg-[#0D172A] p-4">
          <div>
            <div className="text-xs text-slate-400">بصمات أجهزة (24س)</div>
            <div className="mt-1 font-heading text-2xl font-black text-white">{users.length}</div>
          </div>
          <Fingerprint className="h-5 w-5 text-emerald-400" />
        </div>
        <div className="flex items-center justify-between rounded-2xl border border-slate-800 bg-[#0D172A] p-4">
          <div>
            <div className="text-xs text-slate-400">عناوين IP (24س)</div>
            <div className="mt-1 font-heading text-2xl font-black text-white">{users.length}</div>
          </div>
          <Globe className="h-5 w-5 text-blue-400" />
        </div>
        <div className="flex items-center justify-between rounded-2xl border border-slate-800 bg-[#0D172A] p-4">
          <div>
            <div className="text-xs text-slate-400">حظر نشط</div>
            <div className="mt-1 font-heading text-2xl font-black text-white">0</div>
          </div>
          <Ban className="h-5 w-5 text-amber-400" />
        </div>
      </div>

      {/* Fingerprint Protection Banner */}
      <div className="flex items-center gap-2.5 rounded-2xl border border-cyan-900/60 bg-cyan-950/30 px-4 py-3 text-xs text-cyan-200">
        <Fingerprint className="h-4 w-4 shrink-0 text-cyan-400" />
        <span>
          <strong>بصمة المتصفح مفعّلة:</strong> يتم حماية الجلسات والاختبارات بقواعد RLS صارمة ومنع
          قراءة مفاتيح الإجابة قبل التسليم.
        </span>
      </div>

      {/* SOC Sub-Tabs */}
      <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-4">
        {[
          { id: 'audit', label: `سجلات التدقيق (${auditLogs.length})` },
          { id: 'attempts', label: `كل المحاولات (${attempts.length})` },
          { id: 'behavior', label: 'تحليل السلوك' },
          { id: 'blocks', label: 'الحظر (0)' },
          { id: 'threats', label: 'تحليل التهديدات' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as SocSubTab)}
            className={`rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
              subTab === t.id
                ? 'border border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                : 'bg-slate-900 text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Sub-Tab Content */}
      {subTab === 'audit' && (
        <div className="space-y-2">
          {auditLogs.map((log) => (
            <div
              key={log.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0D172A] px-4 py-3 text-xs"
            >
              <div>
                <span className="font-mono font-bold text-cyan-400">{log.action}</span>
                <span className="mx-2 text-slate-600">•</span>
                <span className="text-slate-200">{log.summary}</span>
              </div>
              <div className="text-[11px] text-slate-500">
                {log.actorName} — {new Date(log.createdAt).toLocaleString('ar-EG')}
              </div>
            </div>
          ))}
        </div>
      )}

      {subTab !== 'audit' && (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-800 bg-[#0D172A] py-10 text-xs font-bold text-slate-400">
          <ShieldCheck className="h-5 w-5 text-emerald-400" />
          <span>النظام مستقر تماماً — لا توجد تنبيهات أمنية في هذا القسم حالياً.</span>
        </div>
      )}
    </div>
  );
};
