import { AlertTriangle, FileCode2 } from 'lucide-react';
import {
  firebaseInitError,
  missingFirebaseEnvVars,
} from '../lib/firebase';

export function FirebaseSetupScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-md rounded-2xl border border-amber-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              Firebase Configuration Required
            </h1>
            <p className="text-xs text-slate-500">
              MatchUp needs Firebase environment keys to connect.
            </p>
          </div>
        </div>

        {firebaseInitError && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
            {firebaseInitError}
          </div>
        )}

        {missingFirebaseEnvVars.length > 0 && (
          <div className="mt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Missing Environment Variables
            </p>
            <ul className="mt-2 space-y-1 rounded-xl bg-slate-900 p-3 font-mono text-xs text-emerald-300">
              {missingFirebaseEnvVars.map((key) => (
                <li key={key}>{key}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4 rounded-xl bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
          <div className="mb-1 flex items-center gap-1.5 font-semibold text-slate-800">
            <FileCode2 className="h-4 w-4 text-emerald-600" />
            Quick Setup
          </div>
          <ol className="list-inside list-decimal space-y-1">
            <li>
              Copy <code className="rounded bg-slate-200 px-1">.env.example</code> to{' '}
              <code className="rounded bg-slate-200 px-1">.env</code>.
            </li>
            <li>Fill in your Firebase Web App config values.</li>
            <li>
              Enable <strong>Email/Password</strong>, <strong>Google</strong>,{' '}
              <strong>Apple</strong> &amp; <strong>Anonymous</strong> auth
              and deploy <code className="rounded bg-slate-200 px-1">firestore.rules</code>.
            </li>
            <li>Restart the dev server or re-run the GitHub Pages build.</li>
          </ol>
        </div>
      </div>
    </div>
  );
}
