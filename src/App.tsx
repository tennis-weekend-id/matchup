import { Suspense, lazy } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { BottomNav } from './components/BottomNav';
import { BrandLogo } from './components/BrandLogo';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StatusBanners } from './components/StatusBanners';
import { ToastProvider } from './contexts/ToastContext';
import { FirebaseSetupScreen } from './components/FirebaseSetupScreen';
import { AppDataProvider } from './contexts/AppDataContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ChatReadsProvider } from './contexts/ChatReadsContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { isTrustedAuthUser } from './lib/authHelpers';
import { firebaseInitError, isFirebaseConfigured } from './lib/firebase';

const AuthPage = lazy(() =>
  import('./pages/AuthPage').then((m) => ({ default: m.AuthPage }))
);
const CreateMeetPage = lazy(() =>
  import('./pages/CreateMeetPage').then((m) => ({ default: m.CreateMeetPage }))
);
const HistoryPage = lazy(() =>
  import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage }))
);
const HomePage = lazy(() =>
  import('./pages/HomePage').then((m) => ({ default: m.HomePage }))
);
const LeaderboardPage = lazy(() =>
  import('./pages/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage }))
);
const MeetDetailPage = lazy(() =>
  import('./pages/MeetDetailPage').then((m) => ({ default: m.MeetDetailPage }))
);
const MatchDetailPage = lazy(() =>
  import('./pages/MatchDetailPage').then((m) => ({ default: m.MatchDetailPage }))
);
const PlayersPage = lazy(() =>
  import('./pages/PlayersPage').then((m) => ({ default: m.PlayersPage }))
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const VerifyEmailPage = lazy(() =>
  import('./pages/VerifyEmailPage').then((m) => ({ default: m.VerifyEmailPage }))
);
const VirtualMahjongLobbyPage = lazy(() =>
  import('./pages/VirtualMahjongLobbyPage').then((m) => ({
    default: m.VirtualMahjongLobbyPage,
  }))
);
const VirtualMahjongRoomPage = lazy(() =>
  import('./pages/VirtualMahjongRoomPage').then((m) => ({
    default: m.VirtualMahjongRoomPage,
  }))
);

function RouteLoadingFallback() {
  return (
    <div className="mx-auto max-w-lg px-4 pb-24 pt-6">
      <div className="h-44 animate-pulse rounded-3xl bg-white dark:bg-slate-900" />
    </div>
  );
}

function AppRoutes() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const isImmersiveVirtualTable =
    location.pathname.startsWith('/mahjong/rooms/') ||
    location.pathname.startsWith('/mahjong/practice');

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
      <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
          <Route path="*" element={<AuthPage />} />
        </Routes>
      </Suspense>
    );
  }

  if (!isTrustedAuthUser(user)) {
    return (
      <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
          <Route path="*" element={<VerifyEmailPage />} />
        </Routes>
      </Suspense>
    );
  }

  return (
    <AppDataProvider>
      <ChatReadsProvider>
        <div className="pt-safe min-h-screen bg-slate-50 dark:bg-slate-950">
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[env(safe-area-inset-top)] bg-slate-50/90 backdrop-blur-md dark:bg-slate-950/90"
          />
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/create" element={<CreateMeetPage />} />
              <Route path="/meets/:meetId" element={<MeetDetailPage />} />
              <Route
                path="/meets/:meetId/matches/:matchId"
                element={<MatchDetailPage />}
              />
              <Route path="/players" element={<PlayersPage />} />
              <Route path="/leaderboard" element={<LeaderboardPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/mahjong/virtual" element={<VirtualMahjongLobbyPage />} />
              <Route
                path="/mahjong/practice"
                element={<VirtualMahjongRoomPage practiceMode />}
              />
              <Route
                path="/mahjong/rooms/:roomId"
                element={<VirtualMahjongRoomPage />}
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
          {!isImmersiveVirtualTable && <BottomNav />}
        </div>
      </ChatReadsProvider>
    </AppDataProvider>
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
      <ErrorBoundary>
        <ToastProvider>
          <AuthProvider>
            <HashRouter>
              <StatusBanners />
              <AppRoutes />
            </HashRouter>
          </AuthProvider>
        </ToastProvider>
      </ErrorBoundary>
    </ThemeProvider>
  );
}
