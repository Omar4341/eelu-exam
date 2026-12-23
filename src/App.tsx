import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AppProvider, useApp } from './context/AppContext';
import { AccountPage } from './pages/AccountPage';
import { AdminPage } from './pages/AdminPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExamSessionPage } from './pages/ExamSessionPage';
import { LoginPage } from './pages/LoginPage';
import { ResultsPage } from './pages/ResultsPage';
import { SubjectDetailPage } from './pages/SubjectDetailPage';
import { TicketsPage } from './pages/TicketsPage';

const AppRoutes: React.FC = () => {
  const { currentUser } = useApp();

  if (!currentUser || !currentUser.academicYearId) {
    return <LoginPage />;
  }

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/subjects" element={<DashboardPage />} />
        <Route path="/subjects/:folderId" element={<SubjectDetailPage />} />
        <Route path="/exam/:examId" element={<ExamSessionPage />} />
        <Route path="/results" element={<ResultsPage />} />
        <Route path="/results/:attemptId" element={<ResultsPage />} />
        <Route path="/tickets" element={<TicketsPage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
};

export const App: React.FC = () => {
  return (
    <AppProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AppProvider>
  );
};

export default App;
