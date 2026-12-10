import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import Layout from './components/Layout.jsx';
import LoginPage from './pages/LoginPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import StudentsPage from './pages/StudentsPage.jsx';
import StudentProfilePage from './pages/StudentProfilePage.jsx';
import PendingFeesPage from './pages/PendingFeesPage.jsx';
import PaymentsPage from './pages/PaymentsPage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import RemindersPage from './pages/RemindersPage.jsx';
import VoiceReminderSettingsPage from './pages/VoiceReminderSettingsPage.jsx';

function PlaceholderPage({ title }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6">
      <h1 className="text-2xl font-bold text-navy-900">{title}</h1>
      <p className="text-slate-600 mt-2">Coming in the next phase.</p>
    </div>
  );
}

function ProtectedRoutes() {
  const { admin, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] flex items-center justify-center text-slate-700 text-lg font-medium">
        Loading Hostel Management System...
      </div>
    );
  }

  if (!admin) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/students" element={<StudentsPage />} />
        <Route path="/students/:id" element={<StudentProfilePage />} />
        <Route path="/payments" element={<PaymentsPage />} />
        <Route path="/pending-fees" element={<PendingFeesPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/reminders" element={<RemindersPage />} />
        <Route path="/settings" element={<Navigate to="/settings/voice-reminder" replace />} />
        <Route
          path="/settings/voice-reminder"
          element={<VoiceReminderSettingsPage />}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ProtectedRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
