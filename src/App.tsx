import React, { Component, Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AdminMfaGate } from './components/auth/AdminMfaGate';
import { Layout } from './components/Layout';
import { SiteEntrySplash } from './components/SiteEntrySplash';
import { AppProvider, useApp } from './context/AppContext';
import { LandingPage } from './pages/LandingPage';

// Keep landing route eager (eliminates footer CLS & LCP delay) while lazy-loading secondary/admin routes
const AboutPage = lazy(() => import('./pages/AboutPage').then((mod) => ({ default: mod.AboutPage })));
const AccountPage = lazy(() => import('./pages/AccountPage').then((mod) => ({ default: mod.AccountPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((mod) => ({ default: mod.AdminPage })));
const ChapterSummaryPage = lazy(() =>
  import('./pages/ChapterSummaryPage').then((mod) => ({ default: mod.ChapterSummaryPage }))
);
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((mod) => ({ default: mod.DashboardPage })));
const ExamPdfPage = lazy(() => import('./pages/ExamPdfPage').then((mod) => ({ default: mod.ExamPdfPage })));
const ExamSessionPage = lazy(() => import('./pages/ExamSessionPage').then((mod) => ({ default: mod.ExamSessionPage })));
const LoginPage = lazy(() => import('./pages/LoginPage').then((mod) => ({ default: mod.LoginPage })));
const ResetPasswordPage = lazy(() =>
  import('./pages/ResetPasswordPage').then((mod) => ({ default: mod.ResetPasswordPage }))
);
const ResultsPage = lazy(() => import('./pages/ResultsPage').then((mod) => ({ default: mod.ResultsPage })));
const SubjectDetailPage = lazy(() =>
  import('./pages/SubjectDetailPage').then((mod) => ({ default: mod.SubjectDetailPage }))
);
const TicketsPage = lazy(() => import('./pages/TicketsPage').then((mod) => ({ default: mod.TicketsPage })));

const RouteFallback: React.FC = () => (
  <div className="flex min-h-[85vh] items-center justify-center py-16">
    <div className="h-8 w-8 animate-spin rounded-full border-3 border-blue-200 border-t-[#0080FF] dark:border-slate-700 dark:border-t-sky-400" />
  </div>
);

const ScrollToTop: React.FC = () => {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const targetId = hash.slice(1);
      const raf = window.requestAnimationFrame(() => {
        const el = document.getElementById(targetId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
      return () => window.cancelAnimationFrame(raf);
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname, hash]);
  return null;
};

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, authLoading } = useApp();
  if (authLoading) {
    return (
      <div className="py-20 text-center text-sm font-bold text-slate-500 dark:text-slate-400">
        جاري التحقق من الجلسة...
      </div>
    );
  }
  if (!currentUser || !currentUser.academicYearId) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

const RequireAdmin: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, authLoading } = useApp();
  if (authLoading) {
    return (
      <div className="py-20 text-center text-sm font-bold text-slate-500 dark:text-slate-400">
        جاري التحقق من صلاحيات الأدمن...
      </div>
    );
  }
  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }
  if (currentUser.role !== 'admin') {
    return <Navigate to="/" replace />;
  }
  return <AdminMfaGate>{children}</AdminMfaGate>;
};

const AppRoutes: React.FC = () => {
  const { currentUser, authLoading } = useApp();

  if (!authLoading && currentUser && !currentUser.academicYearId) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <LoginPage />
      </Suspense>
    );
  }

  return (
    <Layout>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
        <Route path="/" element={currentUser ? <DashboardPage mode="dashboard" /> : <LandingPage />} />
        <Route path="/welcome" element={<AboutPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<LoginPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        {/* Accessible to BOTH Guests (ephemeral practice) and Logged-in Students */}
        <Route path="/subjects" element={<DashboardPage mode="subjects" />} />
        <Route path="/subjects/:folderId" element={<SubjectDetailPage />} />
        <Route path="/exam/:examId/summary" element={<ChapterSummaryPage />} />
        <Route path="/exam/:examId/pdf" element={<ExamPdfPage />} />
        <Route path="/exam/:examId" element={<ExamSessionPage />} />
        <Route path="/results/:attemptId" element={<ResultsPage />} />
        <Route
          path="/results"
          element={
            <ProtectedRoute>
              <ResultsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tickets"
          element={
            <ProtectedRoute>
              <TicketsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/account"
          element={
            <ProtectedRoute>
              <AccountPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <RequireAdmin>
              <Suspense
                fallback={
                  <div className="py-20 text-center text-sm font-bold text-slate-500 dark:text-slate-400">
                    جاري تحميل لوحة الأدمن...
                  </div>
                }
              >
                <AdminPage />
              </Suspense>
            </RequireAdmin>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Layout>
  );
};

const CHUNK_ERROR_RE =
  /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk|ChunkLoadError/i;

class AppErrorBoundary extends Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    if (CHUNK_ERROR_RE.test(error?.message ?? '')) {
      const key = 'etqan_chunk_reload_ts';
      const last = Number(sessionStorage.getItem(key) || '0');
      if (!Number.isFinite(last) || Date.now() - last > 15_000) {
        sessionStorage.setItem(key, String(Date.now()));
        window.location.reload();
      }
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div dir="rtl" className="flex min-h-screen items-center justify-center px-4 py-12">
          <div className="app-card max-w-md space-y-4 rounded-3xl p-7 text-center">
            <h1 className="font-heading text-xl font-black text-slate-900 dark:text-white">
              حدث تحديث أو خطأ غير متوقع في الصفحة
            </h1>
            <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
              غالباً تم نشر تحديث جديد للمنصة أثناء فتح الصفحة. اضغط إعادة التحميل لتحديث النسخة فوراً.
            </p>
            <p
              dir="ltr"
              className="rounded-xl bg-slate-100 px-3 py-2 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
            >
              {this.state.error.message || 'Unknown render error'}
            </p>
            <button
              type="button"
              onClick={() => {
                sessionStorage.removeItem('etqan_chunk_reload_ts');
                window.location.reload();
              }}
              className="touch-target w-full cursor-pointer rounded-xl bg-[#0080FF] px-5 py-3 font-heading text-sm font-extrabold text-white shadow-sm transition hover:bg-[#0861C5]"
            >
              إعادة تحميل الصفحة
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export const App: React.FC = () => {
  return (
    <AppErrorBoundary>
      <AppProvider>
        <SiteEntrySplash />
        <BrowserRouter>
          <ScrollToTop />
          <AppRoutes />
        </BrowserRouter>
      </AppProvider>
    </AppErrorBoundary>
  );
};

export default App;
