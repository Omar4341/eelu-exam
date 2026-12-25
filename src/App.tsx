import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AdminMfaGate } from './components/auth/AdminMfaGate';
import { Layout } from './components/Layout';
import { SiteEntrySplash } from './components/SiteEntrySplash';
import { AppProvider, useApp } from './context/AppContext';
import { AboutPage } from './pages/AboutPage';
import { AccountPage } from './pages/AccountPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExamSessionPage } from './pages/ExamSessionPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { ResultsPage } from './pages/ResultsPage';
import { SubjectDetailPage } from './pages/SubjectDetailPage';
import { TicketsPage } from './pages/TicketsPage';

// Lazy-load AdminPage so students never download admin bundle code
const AdminPage = lazy(() =>
  import('./pages/AdminPage').then((mod) => ({ default: mod.AdminPage }))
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
    return <LoginPage />;
  }

  return (
    <Layout>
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
