import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { UserDto } from '../shared/types';
import { AppShell } from './components/AppShell';
import { api } from './lib/api';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { DirectSignPage } from './pages/DirectSignPage';
import { DocumentEditorPage } from './pages/DocumentEditorPage';
import { OutboxPage } from './pages/OutboxPage';
import { SettingsPage } from './pages/SettingsPage';
import { SigningPage } from './pages/SigningPage';
import { TemplatesPage } from './pages/TemplatesPage';
import { VerifyPage } from './pages/VerifyPage';

export function App() {
  const [user, setUser] = useState<UserDto | null>(null);
  const [config, setConfig] = useState({
    demoLoginEnabled: true,
    signupEnabled: true,
    smtpEnabled: false,
  });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    api.auth
      .me()
      .then((res) => {
        setUser(res.user);
        setConfig(res.config);
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  const handleLogout = async () => {
    await api.auth.logout();
    setUser(null);
  };

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        {/* Public Recipient & Verification Routes */}
        <Route path="/sign/:token" element={<SigningPage />} />
        <Route path="/t/:token" element={<DirectSignPage />} />
        <Route
          path="/verify"
          element={
            user ? (
              <AppShell user={user} onLogout={handleLogout}>
                <VerifyPage embedded />
              </AppShell>
            ) : (
              <VerifyPage />
            )
          }
        />

        {/* Auth Route */}
        <Route
          path="/auth"
          element={
            user ? (
              <Navigate to="/" replace />
            ) : (
              <AuthPage
                demoLoginEnabled={config.demoLoginEnabled}
                signupEnabled={config.signupEnabled}
                onAuthenticated={setUser}
              />
            )
          }
        />

        {/* Authenticated Workspace Routes */}
        <Route
          path="/"
          element={
            user ? (
              <AppShell user={user} onLogout={handleLogout}>
                <DashboardPage />
              </AppShell>
            ) : (
              <Navigate to="/auth" replace />
            )
          }
        />
        <Route
          path="/documents/:id"
          element={
            user ? (
              <AppShell user={user} onLogout={handleLogout}>
                <DocumentEditorPage />
              </AppShell>
            ) : (
              <Navigate to="/auth" replace />
            )
          }
        />
        <Route
          path="/templates"
          element={
            user ? (
              <AppShell user={user} onLogout={handleLogout}>
                <TemplatesPage />
              </AppShell>
            ) : (
              <Navigate to="/auth" replace />
            )
          }
        />
        <Route
          path="/outbox"
          element={
            user ? (
              <AppShell user={user} onLogout={handleLogout}>
                <OutboxPage />
              </AppShell>
            ) : (
              <Navigate to="/auth" replace />
            )
          }
        />
        <Route
          path="/settings"
          element={
            user ? (
              <AppShell user={user} onLogout={handleLogout}>
                <SettingsPage user={user} onUserUpdated={setUser} />
              </AppShell>
            ) : (
              <Navigate to="/auth" replace />
            )
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
