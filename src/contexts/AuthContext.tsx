import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from '../lib/firebase';
import type { Sport, UserProfile } from '../types';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  emailVerified: boolean;
  loading: boolean;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (
    email: string,
    password: string,
    displayName: string
  ) => Promise<void>;
  signInAsGuest: (displayName: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  updateUserProfile: (updates: {
    displayName?: string;
    preferredSports?: Sport[];
  }) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function ensureUserProfile(
  firebaseUser: User,
  fallbackName?: string
): Promise<UserProfile> {
  const now = Date.now();
  const resolvedName =
    fallbackName?.trim() ||
    firebaseUser.displayName?.trim() ||
    (firebaseUser.isAnonymous
      ? `Guest-${firebaseUser.uid.slice(0, 4).toUpperCase()}`
      : firebaseUser.email?.split('@')[0] || 'Player');

  if (!db) {
    return {
      uid: firebaseUser.uid,
      displayName: resolvedName,
      email: firebaseUser.email,
      isAnonymous: firebaseUser.isAnonymous,
      preferredSports: ['table_tennis', 'tennis', 'padel'],
      createdAt: now,
      updatedAt: now,
    };
  }

  const userRef = doc(db, 'users', firebaseUser.uid);
  const snap = await getDoc(userRef);

  if (snap.exists()) {
    const existing = snap.data() as UserProfile;
    if (fallbackName?.trim() && fallbackName.trim() !== existing.displayName) {
      const updated: UserProfile = {
        ...existing,
        displayName: fallbackName.trim(),
        updatedAt: now,
      };
      await setDoc(userRef, updated, { merge: true });
      return updated;
    }
    return existing;
  }

  const freshProfile: UserProfile = {
    uid: firebaseUser.uid,
    displayName: resolvedName,
    email: firebaseUser.email ?? null,
    isAnonymous: firebaseUser.isAnonymous,
    preferredSports: ['table_tennis', 'tennis', 'padel'],
    createdAt: now,
    updatedAt: now,
  };
  await setDoc(userRef, freshProfile);
  return freshProfile;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [emailVerified, setEmailVerified] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(isFirebaseConfigured);

  useEffect(() => {
    if (!auth || !isFirebaseConfigured) {
      setLoading(false);
      return;
    }

    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setEmailVerified(Boolean(firebaseUser?.emailVerified));
      if (
        firebaseUser &&
        (firebaseUser.isAnonymous || firebaseUser.emailVerified)
      ) {
        try {
          const prof = await ensureUserProfile(firebaseUser);
          setProfile(prof);
        } catch {
          setProfile({
            uid: firebaseUser.uid,
            displayName:
              firebaseUser.displayName ||
              `Player-${firebaseUser.uid.slice(0, 4)}`,
            email: firebaseUser.email,
            isAnonymous: firebaseUser.isAnonymous,
            preferredSports: ['table_tennis', 'tennis', 'padel'],
            createdAt: Date.now(),
            updatedAt: Date.now(),
          });
        }
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return unsub;
  }, []);

  async function signInWithEmail(email: string, password: string) {
    if (!auth) throw new Error('Firebase Auth is not initialized.');
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }

  async function signUpWithEmail(
    email: string,
    password: string,
    displayName: string
  ) {
    if (!auth) throw new Error('Firebase Auth is not initialized.');
    const trimmedName = displayName.trim();
    if (!trimmedName) throw new Error('Display name is required.');

    const cred = await createUserWithEmailAndPassword(
      auth,
      email.trim(),
      password
    );
    await updateProfile(cred.user, { displayName: trimmedName });
    await sendEmailVerification(cred.user);
    setEmailVerified(cred.user.emailVerified);
  }

  async function resendVerificationEmail() {
    if (!auth?.currentUser) {
      throw new Error('No signed-in user found.');
    }
    await sendEmailVerification(auth.currentUser);
  }

  async function refreshVerificationStatus(): Promise<boolean> {
    if (!auth?.currentUser) return false;
    await auth.currentUser.reload();
    const verified = auth.currentUser.emailVerified;
    if (verified) {
      await auth.currentUser.getIdToken(true);
      const prof = await ensureUserProfile(auth.currentUser);
      setProfile(prof);
    }
    setUser(auth.currentUser);
    setEmailVerified(verified);
    return verified;
  }

  async function signInAsGuest(displayName: string) {
    if (!auth) throw new Error('Firebase Auth is not initialized.');
    const trimmedName = displayName.trim() || 'Guest Player';
    const cred = await signInAnonymously(auth);
    await updateProfile(cred.user, { displayName: trimmedName });
    const prof = await ensureUserProfile(cred.user, trimmedName);
    setProfile(prof);
  }

  async function updateUserProfile(updates: {
    displayName?: string;
    preferredSports?: Sport[];
  }) {
    if (!auth?.currentUser || !profile) {
      throw new Error('You must be signed in to update your profile.');
    }
    const nextName =
      updates.displayName !== undefined
        ? updates.displayName.trim()
        : profile.displayName;
    if (!nextName) {
      throw new Error('Display name cannot be empty.');
    }

    if (nextName !== auth.currentUser.displayName) {
      await updateProfile(auth.currentUser, { displayName: nextName });
    }

    const nextProfile: UserProfile = {
      ...profile,
      displayName: nextName,
      preferredSports: updates.preferredSports ?? profile.preferredSports,
      updatedAt: Date.now(),
    };

    if (db) {
      await setDoc(doc(db, 'users', profile.uid), nextProfile, { merge: true });
    }
    setProfile(nextProfile);
  }

  async function signOut() {
    if (!auth) return;
    await firebaseSignOut(auth);
    setProfile(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        emailVerified,
        loading,
        signInWithEmail,
        signUpWithEmail,
        signInAsGuest,
        resendVerificationEmail,
        refreshVerificationStatus,
        updateUserProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
