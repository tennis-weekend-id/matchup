import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { BottomNav } from './components/BottomNav';
import { FirebaseSetupScreen } from './components/FirebaseSetupScreen';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ChatReadsProvider } from './contexts/ChatReadsContext';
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
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-emerald-200 border-t-emerald-600" />
          <p className="text-xs font-semibold text-slate-500">
            Loading MatchUp...
          </p>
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
      <div className="min-h-screen bg-slate-50">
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
    return <FirebaseSetupScreen />;
  }

  return (
    <AuthProvider>
      <HashRouter>
        <AppRoutes />
      </HashRouter>
    </AuthProvider>
  );
}
