import { useEffect, useState } from 'react';
import { LogOut, MailCheck, RefreshCw, Send } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export function VerifyEmailPage() {
  const { user, resendVerificationEmail, refreshVerificationStatus, signOut } =
    useAuth();
  const [checking, setChecking] = useState(false);
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function handleCheckVerified() {
    setChecking(true);
    setError(null);
    setMessage(null);
    try {
      const ok = await refreshVerificationStatus();
      if (!ok) {
        setMessage(
          'Not verified yet. Open the verification link in your inbox (check spam too), then tap again.'
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to check verification.'
      );
    } finally {
      setChecking(false);
    }
  }

  async function handleResend() {
    setSending(true);
    setError(null);
    setMessage(null);
    try {
      await resendVerificationEmail();
      setCooldown(60);
      setMessage('Verification email sent! Check your inbox and spam folder.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to resend verification email.'
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] dark:bg-slate-950">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-400">
          <MailCheck className="h-6 w-6" />
        </div>

        <h1 className="mt-4 text-xl font-black tracking-tight text-slate-900 dark:text-slate-100">
          Verify your email
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          We sent a verification link to{' '}
          <strong className="text-slate-900 dark:text-slate-100">{user?.email}</strong>. Click the
          link in your inbox before joining or hosting meets.
        </p>

        {message && (
          <div className="mt-4 rounded-xl bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            {message}
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="mt-5 space-y-2.5">
          <button
            type="button"
            onClick={handleCheckVerified}
            disabled={checking}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Checking...' : "I've Verified — Continue"}
          </button>

          <button
            type="button"
            onClick={handleResend}
            disabled={sending || cooldown > 0}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-bold text-slate-800 transition hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Send className="h-3.5 w-3.5" />
            {cooldown > 0
              ? `Resend available in ${cooldown}s`
              : sending
              ? 'Sending...'
              : 'Resend Verification Email'}
          </button>

          <button
            type="button"
            onClick={signOut}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl text-xs font-bold text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out / Use Another Account
          </button>
        </div>
      </div>
    </div>
  );
}
