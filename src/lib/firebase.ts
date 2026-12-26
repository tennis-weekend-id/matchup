import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAnalytics, isSupported, type Analytics } from 'firebase/analytics';
import { getAuth, type Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';

const REQUIRED_ENV_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

const env = import.meta.env;

export const missingFirebaseEnvVars = REQUIRED_ENV_KEYS.filter((key) => {
  const value = env[key];
  return !value || value.trim() === '' || value.startsWith('your-');
});

export const isFirebaseConfigured = missingFirebaseEnvVars.length === 0;

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let analytics: Analytics | null = null;
let appCheckReady: Promise<void> = Promise.resolve();
let firebaseInitError: string | null = null;

if (isFirebaseConfigured) {
  try {
    const firebaseConfig = {
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: env.VITE_FIREBASE_APP_ID,
      ...(env.VITE_FIREBASE_MEASUREMENT_ID
        ? { measurementId: env.VITE_FIREBASE_MEASUREMENT_ID }
        : {}),
    };

    app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
    auth = getAuth(app);

    if (env.VITE_FIREBASE_MEASUREMENT_ID && typeof window !== 'undefined') {
      isSupported()
        .then((supported) => {
          if (supported && app) {
            analytics = getAnalytics(app);
          }
        })
        .catch(() => {});
    }

    if (typeof window !== 'undefined' && app) {
      const firebaseApp = app;
      const recaptchaSiteKey = env.VITE_FIREBASE_RECAPTCHA_SITE_KEY?.trim() || '';
      const debugTokenEnv = env.DEV
        ? env.VITE_FIREBASE_APPCHECK_DEBUG_TOKEN?.trim() || ''
        : '';

      if (recaptchaSiteKey || debugTokenEnv) {
        if (debugTokenEnv) {
          (
            globalThis as typeof globalThis & {
              FIREBASE_APPCHECK_DEBUG_TOKEN?: string | boolean;
            }
          ).FIREBASE_APPCHECK_DEBUG_TOKEN =
            debugTokenEnv === 'true' ? true : debugTokenEnv;
        }

        appCheckReady = import('firebase/app-check')
          .then(({ initializeAppCheck, ReCaptchaV3Provider }) => {
            initializeAppCheck(firebaseApp, {
              provider: new ReCaptchaV3Provider(
                recaptchaSiteKey || 'debug-placeholder-site-key'
              ),
              isTokenAutoRefreshEnabled: true,
            });
          })
          .catch(() => {});
      }
    }

    try {
      db = initializeFirestore(app, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      });
    } catch {
      db = getFirestore(app);
    }
  } catch (err) {
    firebaseInitError =
      err instanceof Error ? err.message : 'Failed to initialize Firebase SDK.';
  }
}

export { app, auth, db, analytics, appCheckReady, firebaseInitError };
