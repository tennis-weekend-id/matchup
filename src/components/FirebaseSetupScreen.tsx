import { AlertTriangle, FileCode2 } from 'lucide-react';
import {
  firebaseInitError,
  missingFirebaseEnvVars,
} from '../lib/firebase';

export function FirebaseSetupScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] dark:bg-slate-950">
      <div className="w-full max-w-md rounded-2xl border border-amber-200 bg-white p-6 shadow-sm dark:border-amber-800/70 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Firebase Configuration Required
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              MatchUp needs Firebase environment keys to connect.
            </p>
          </div>
        </div>

        {firebaseInitError && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-300">
            {firebaseInitError}
          </div>
        )}

        {missingFirebaseEnvVars.length > 0 && (
          <div className="mt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Missing Environment Variables
            </p>
            <ul className="mt-2 space-y-1 rounded-xl bg-slate-900 p-3 font-mono text-xs text-emerald-300 dark:bg-slate-950">
              {missingFirebaseEnvVars.map((key) => (
                <li key={key}>{key}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4 rounded-xl bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
          <div className="mb-1 flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
            <FileCode2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Quick Setup
          </div>
          <ol className="list-inside list-decimal space-y-1">
            <li>
              Copy <code className="rounded bg-slate-200 px-1 dark:bg-slate-700">.env.example</code> to{' '}
              <code className="rounded bg-slate-200 px-1 dark:bg-slate-700">.env</code>.
            </li>
            <li>Fill in your Firebase Web App config values.</li>
            <li>
              Enable <strong>Email/Password</strong>, <strong>Google</strong>,{' '}
              <strong>Apple</strong> &amp; <strong>Anonymous</strong> auth
              and deploy <code className="rounded bg-slate-200 px-1 dark:bg-slate-700">firestore.rules</code>.
            </li>
            <li>Restart the dev server or re-run the GitHub Pages build.</li>
          </ol>
        </div>
      </div>
    </div>
  );
}
