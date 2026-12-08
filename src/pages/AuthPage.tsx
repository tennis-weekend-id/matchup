import { useState, type SubmitEvent } from 'react';
import { LogIn, UserPlus, Zap } from 'lucide-react';
import { AppFooter } from '../components/AppFooter';
import { BrandLogo } from '../components/BrandLogo';
import { InstallBanner } from '../components/InstallBanner';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { useAuth } from '../contexts/AuthContext';
import { formatAuthError, isPopupCancelledError } from '../lib/authHelpers';

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.29v3.09A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28V6.63H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.37l3.99-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.63l3.99 3.09C6.23 6.87 8.88 4.76 12 4.76Z"
      />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg
      className="h-4 w-4 shrink-0 fill-current"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d="M16.36 12.76c.03 2.9 2.55 3.86 2.58 3.88-.02.07-.4 1.38-1.33 2.74-.8 1.18-1.64 2.35-2.95 2.37-1.29.02-1.7-.77-3.17-.77-1.48 0-1.94.75-3.16.8-1.27.04-2.23-1.27-3.04-2.44-1.66-2.4-2.93-6.77-1.23-9.73.85-1.47 2.37-2.4 4.02-2.42 1.25-.02 2.43.84 3.19.84.76 0 2.19-1.04 3.69-.89.63.03 2.4.25 3.53 1.91-.09.06-2.11 1.23-2.13 3.71Zm-2.43-7.03c.67-.81 1.12-1.94 1-3.07-.96.04-2.12.64-2.81 1.45-.62.71-1.16 1.86-1.01 2.96 1.07.08 2.15-.53 2.82-1.34Z" />
    </svg>
  );
}

export function AuthPage() {
  const {
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    signInWithApple,
    signInAsGuest,
    redirectError,
    clearRedirectError,
  } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [guestName, setGuestName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [oauthProviderLoading, setOauthProviderLoading] = useState<
    'google' | 'apple' | null
  >(null);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isBusy = submitting || oauthProviderLoading !== null;

  async function handleOAuthLogin(provider: 'google' | 'apple') {
    setError(null);
    setOauthError(null);
    clearRedirectError();
    setOauthProviderLoading(provider);
    try {
      if (provider === 'google') {
        await signInWithGoogle();
      } else {
        await signInWithApple();
      }
    } catch (err) {
      if (!isPopupCancelledError(err)) {
        setOauthError(
          formatAuthError(
            err,
            `Failed to sign in with ${provider === 'google' ? 'Google' : 'Apple'}.`
          )
        );
      }
    } finally {
      setOauthProviderLoading(null);
    }
  }

  async function handleEmailSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setOauthError(null);
    clearRedirectError();
    setSubmitting(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
      } else {
        await signUpWithEmail(email, password, displayName);
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGuestLogin(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setOauthError(null);
    clearRedirectError();
    setSubmitting(true);
    try {
      await signInAsGuest(guestName || 'Guest Player');
    } catch (err) {
      setError(
        formatAuthError(
          err,
          'Guest login failed. Check Firebase Anonymous Auth settings.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="pt-safe min-h-screen bg-slate-50 px-4 dark:bg-slate-950">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[env(safe-area-inset-top)] bg-slate-50/90 backdrop-blur-md dark:bg-slate-950/90"
      />
      <div className="mx-auto max-w-md space-y-5 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {/* Brand Header */}
        <div className="flex items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-3.5">
            <BrandLogo size="lg" />
            <div>
              <div className="flex flex-wrap items-baseline gap-1.5">
                <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-slate-100">
                  MatchUp
                </h1>
                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  by Tennis Weekend
                </span>
              </div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Table Tennis · Tennis · Padel Meet Organizer
              </p>
            </div>
          </div>
          <ThemeToggleButton />
        </div>

        {/* PWA Install Instructions Banner */}
        <InstallBanner />

        {/* Social + Email / Password Card */}
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleOAuthLogin('google')}
              className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <GoogleIcon />
              {oauthProviderLoading === 'google'
                ? 'Connecting to Google...'
                : 'Continue with Google'}
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleOAuthLogin('apple')}
              className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl bg-black px-4 text-sm font-bold text-white transition hover:bg-slate-900 disabled:opacity-60 dark:border dark:border-slate-700"
            >
              <AppleIcon />
              {oauthProviderLoading === 'apple'
                ? 'Connecting to Apple...'
                : 'Continue with Apple'}
            </button>
          </div>

          {(oauthError || redirectError) && (
            <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              {oauthError || redirectError}
            </div>
          )}

          <div className="my-4 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              or use email
            </span>
            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
              }}
              className={`min-h-[40px] rounded-lg text-xs font-bold transition ${
                mode === 'signin'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`min-h-[40px] rounded-lg text-xs font-bold transition ${
                mode === 'signup'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleEmailSubmit} className="mt-4 space-y-3">
            {mode === 'signup' && (
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Player Name
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Steven"
                  className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-emerald-900/60"
                />
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-emerald-900/60"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 6 characters"
                className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-emerald-900/60"
              />
            </div>

            {error && (
              <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isBusy}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              {mode === 'signin' ? (
                <>
                  <LogIn className="h-4 w-4" />
                  {submitting ? 'Signing in...' : 'Sign In'}
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4" />
                  {submitting ? 'Creating account...' : 'Sign Up'}
                </>
              )}
            </button>
          </form>
        </div>

        {/* Quick Guest Login */}
        <div className="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-5 dark:border-emerald-800/70 dark:bg-emerald-950/40">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Quick Guest Access
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Jump right into a meet lobby without creating a password.
          </p>

          <form onSubmit={handleGuestLogin} className="mt-3 flex gap-2">
            <input
              type="text"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="Your name (e.g. Alex)"
              className="h-11 min-w-0 flex-1 rounded-xl border border-emerald-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-emerald-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-emerald-900/60"
            />
            <button
              type="submit"
              disabled={isBusy}
              className="min-h-[44px] shrink-0 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              Continue
            </button>
          </form>
        </div>

        {/* Brand & Version Footer */}
        <AppFooter className="pt-1" />
      </div>
    </div>
  );
}
