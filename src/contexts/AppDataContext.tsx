import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from './AuthContext';
import { isTrustedAuthUser } from '../lib/authHelpers';
import {
  buildGuestLinkMap,
  buildGuestNameMap,
  buildUserNameMap,
} from '../lib/guestIdentity';
import { subscribeCompletedMatches } from '../lib/matchService';
import {
  subscribeGuests,
  subscribeRegisteredUsers,
} from '../lib/playerService';
import type {
  GuestLinkTarget,
  GuestPlayer,
  Match,
  UserProfile,
} from '../types';

interface AppDataContextValue {
  users: UserProfile[];
  guests: GuestPlayer[];
  loadingUsers: boolean;
  loadingGuests: boolean;
  directoryError: string | null;
  guestLinks: Map<string, GuestLinkTarget>;
  guestNames: Map<string, string>;
  userNames: Map<string, string>;
  completedMatches: Match[];
  loadingCompletedMatches: boolean;
  completedMatchesError: string | null;
  ensureCompletedMatches: () => void;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

export function AppDataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const isTrusted = Boolean(user && isTrustedAuthUser(user));

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [guests, setGuests] = useState<GuestPlayer[]>([]);
  const [loadingUsers, setLoadingUsers] = useState<boolean>(isTrusted);
  const [loadingGuests, setLoadingGuests] = useState<boolean>(isTrusted);
  const [directoryError, setDirectoryError] = useState<string | null>(null);

  const [completedSubscribed, setCompletedSubscribed] = useState(false);
  const [completedMatches, setCompletedMatches] = useState<Match[]>([]);
  const [loadingCompletedMatches, setLoadingCompletedMatches] =
    useState<boolean>(false);
  const [completedMatchesError, setCompletedMatchesError] = useState<
    string | null
  >(null);

  useEffect(() => {
    if (!isTrusted || !user?.uid) {
      setUsers([]);
      setGuests([]);
      setLoadingUsers(false);
      setLoadingGuests(false);
      setDirectoryError(null);
      setCompletedSubscribed(false);
      setCompletedMatches([]);
      setLoadingCompletedMatches(false);
      setCompletedMatchesError(null);
      return;
    }

    setLoadingUsers(true);
    setLoadingGuests(true);
    setDirectoryError(null);

    const unsubUsers = subscribeRegisteredUsers(
      (list) => {
        setUsers(list);
        setLoadingUsers(false);
      },
      (err) => {
        setDirectoryError(err.message);
        setLoadingUsers(false);
      }
    );

    const unsubGuests = subscribeGuests(
      (list) => {
        setGuests(list);
        setLoadingGuests(false);
      },
      (err) => {
        setDirectoryError(
          err.message.includes('permission')
            ? 'Unable to load guest list. Deploy the latest firestore.rules in Firebase Console.'
            : err.message
        );
        setLoadingGuests(false);
      }
    );

    return () => {
      unsubUsers();
      unsubGuests();
    };
  }, [isTrusted, user?.uid]);

  useEffect(() => {
    if (!isTrusted || !completedSubscribed) return;

    setLoadingCompletedMatches(true);
    setCompletedMatchesError(null);
    const unsub = subscribeCompletedMatches(
      (list) => {
        setCompletedMatches(list);
        setLoadingCompletedMatches(false);
      },
      (err) => {
        setCompletedMatchesError(err.message);
        setLoadingCompletedMatches(false);
      }
    );
    return unsub;
  }, [isTrusted, completedSubscribed]);

  const ensureCompletedMatches = useCallback(() => {
    setCompletedSubscribed(true);
  }, []);

  const guestLinks = useMemo(
    () => buildGuestLinkMap(guests, users),
    [guests, users]
  );

  const guestNames = useMemo(() => buildGuestNameMap(guests), [guests]);
  const userNames = useMemo(() => buildUserNameMap(users), [users]);

  return (
    <AppDataContext
      value={{
        users,
        guests,
        loadingUsers,
        loadingGuests,
        directoryError,
        guestLinks,
        guestNames,
        userNames,
        completedMatches,
        loadingCompletedMatches,
        completedMatchesError,
        ensureCompletedMatches,
      }}
    >
      {children}
    </AppDataContext>
  );
}

export function useAppData(): AppDataContextValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) {
    throw new Error('useAppData must be used inside an AppDataProvider');
  }
  return ctx;
}
