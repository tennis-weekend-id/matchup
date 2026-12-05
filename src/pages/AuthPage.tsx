import { useState, type FormEvent } from 'react';
import { Flame, LogIn, UserPlus, Zap } from 'lucide-react';
import { InstallBanner } from '../components/InstallBanner';
import { useAuth } from '../contexts/AuthContext';

export function AuthPage() {
  const { signInWithEmail, signUpWithEmail, signInAsGuest } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [guestName, setGuestName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleEmailSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
      } else {
        await signUpWithEmail(email, password, displayName);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Authentication failed. Try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGuestLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await signInAsGuest(guestName || 'Guest Player');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Guest login failed. Check Firebase Anonymous Auth settings.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6">
      <div className="mx-auto max-w-md space-y-5">
        {/* Brand Header */}
        <div className="flex items-center gap-3 pt-2">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-emerald-400 shadow-sm">
            <Flame className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900">
              MatchUp
            </h1>
            <p className="text-xs font-medium text-slate-500">
              Table Tennis · Tennis · Padel Meet Organizer
            </p>
          </div>
        </div>

        {/* PWA Install Instructions Banner */}
        <InstallBanner />

        {/* Email / Password Card */}
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
              }}
              className={`min-h-[40px] rounded-lg text-xs font-bold transition ${
                mode === 'signin'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600'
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
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleEmailSubmit} className="mt-4 space-y-3">
            {mode === 'signup' && (
              <div>
                <label className="text-xs font-semibold text-slate-600">
                  Player Name
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Steven"
                  className="mt-1 h-11 w-full rounded-xl border border-slate-300 px-3 text-sm font-medium focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                />
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-slate-600">
                Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1 h-11 w-full rounded-xl border border-slate-300 px-3 text-sm font-medium focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600">
                Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 6 characters"
                className="mt-1 h-11 w-full rounded-xl border border-slate-300 px-3 text-sm font-medium focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              />
            </div>

            {error && (
              <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white transition hover:bg-slate-800 disabled:opacity-60"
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
        <div className="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-5">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-emerald-700" />
            <h2 className="text-sm font-bold text-slate-900">
              Quick Guest Access
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Jump right into a meet lobby without creating a password.
          </p>

          <form onSubmit={handleGuestLogin} className="mt-3 flex gap-2">
            <input
              type="text"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="Your name (e.g. Alex)"
              className="h-11 min-w-0 flex-1 rounded-xl border border-emerald-300 bg-white px-3 text-sm font-medium focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
            />
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] shrink-0 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              Continue
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
