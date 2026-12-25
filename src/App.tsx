import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AdminMfaGate } from './components/auth/AdminMfaGate';
import { Layout } from './components/Layout';
import { SiteEntrySplash } from './components/SiteEntrySplash';
import { AppProvider, useApp } from './context/AppContext';

// Lazy-load all route pages so initial load stays ultra-lightweight and students never download admin code
const AboutPage = lazy(() => import('./pages/AboutPage').then((mod) => ({ default: mod.AboutPage })));
const AccountPage = lazy(() => import('./pages/AccountPage').then((mod) => ({ default: mod.AccountPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((mod) => ({ default: mod.AdminPage })));
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((mod) => ({ default: mod.DashboardPage })));
const ExamSessionPage = lazy(() => import('./pages/ExamSessionPage').then((mod) => ({ default: mod.ExamSessionPage })));
const LandingPage = lazy(() => import('./pages/LandingPage').then((mod) => ({ default: mod.LandingPage })));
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
  <div className="flex min-h-[40vh] items-center justify-center py-16">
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

export const App: React.FC = () => {
  return (
    <AppProvider>
      <SiteEntrySplash />
      <BrowserRouter>
        <ScrollToTop />
        <AppRoutes />
      </BrowserRouter>
    </AppProvider>
  );
};

export default App;
