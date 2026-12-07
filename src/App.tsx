import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { BottomNav } from './components/BottomNav';
import { BrandLogo } from './components/BrandLogo';
import { FirebaseSetupScreen } from './components/FirebaseSetupScreen';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ChatReadsProvider } from './contexts/ChatReadsContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { isTrustedAuthUser } from './lib/authHelpers';
import { firebaseInitError, isFirebaseConfigured } from './lib/firebase';
import { AuthPage } from './pages/AuthPage';
import { CreateMeetPage } from './pages/CreateMeetPage';
import { HistoryPage } from './pages/HistoryPage';
import { HomePage } from './pages/HomePage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { MeetDetailPage } from './pages/MeetDetailPage';
import { PlayersPage } from './pages/PlayersPage';
import { ProfilePage } from './pages/ProfilePage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';

function AppRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="pt-safe flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex flex-col items-center gap-3">
          <BrandLogo size="lg" />
          <div className="h-7 w-7 animate-spin rounded-full border-3 border-emerald-200 border-t-emerald-600 dark:border-emerald-900 dark:border-t-emerald-400" />
          <div className="text-center">
            <p className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
              MatchUp
            </p>
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              by Tennis Weekend
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="*" element={<AuthPage />} />
      </Routes>
    );
  }

  if (!isTrustedAuthUser(user)) {
    return (
      <Routes>
        <Route path="*" element={<VerifyEmailPage />} />
      </Routes>
    );
  }

  return (
    <ChatReadsProvider>
      <div className="pt-safe min-h-screen bg-slate-50 dark:bg-slate-950">
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[env(safe-area-inset-top)] bg-slate-50/90 backdrop-blur-md dark:bg-slate-950/90"
        />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/create" element={<CreateMeetPage />} />
          <Route path="/meets/:meetId" element={<MeetDetailPage />} />
          <Route path="/players" element={<PlayersPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <BottomNav />
      </div>
    </ChatReadsProvider>
  );
}

export default function App() {
  if (!isFirebaseConfigured || firebaseInitError) {
    return (
      <ThemeProvider>
        <FirebaseSetupScreen />
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
      <AuthProvider>
        <HashRouter>
          <AppRoutes />
        </HashRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
