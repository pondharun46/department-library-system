import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
  type ReactNode,
} from 'react';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import {
  signInWithEmail,
  signOut,
  validateActiveAccount,
  AuthError,
} from '@/services/auth';
import type { Profile, RoleId } from '@/types';

interface AuthContextValue {
  profile: Profile | null;
  session: Session | null;
  loading: boolean;
  error: string | null;
  isPasswordRecovery: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  clearError: () => void;
}

const AuthContext =
  createContext<AuthContextValue | undefined>(
    undefined,
  );

export function AuthProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [profile, setProfile] =
    useState<Profile | null>(null);

  const [session, setSession] =
    useState<Session | null>(null);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState<string | null>(null);

  const [isPasswordRecovery, setIsPasswordRecovery] =
    useState(false);

  const loadedUserIdRef = useRef<string | null>(null);
  const profileRef = useRef<Profile | null>(null);
  const currentSessionUserIdRef = useRef<string | null>(null);
  const inFlightUserIdRef = useRef<string | null>(null);
  const authGenerationRef = useRef(0);
  const signingInRef = useRef(false);
  const mountedRef = useRef(true);
  const pendingTimersRef = useRef<Set<number>>(new Set());

  const clearPendingTimers = useCallback(() => {
    for (const timerId of pendingTimersRef.current) {
      window.clearTimeout(timerId);
    }
    pendingTimersRef.current.clear();
  }, []);

  const clearError = useCallback(
    () => setError(null),
    [],
  );

  /*
   * Retrieve and validate the active profile without mutating React state.
   * Callers verify generation and session ownership before applying results.
   */
  const loadProfile = useCallback(
    async (
      userId: string,
    ): Promise<Profile | null> => {
      try {
        return await validateActiveAccount(userId);
      } catch (err) {
        console.error(
          '[auth] Failed to load profile:',
          err,
        );

        return null;
      }
    },
    [],
  );

  /*
   * Synchronize authentication state from Supabase Auth events.
   *
   * INITIAL_SESSION handles initial session restoration so mount does not
   * trigger duplicate concurrent profile fetches alongside getSession().
   * All async Supabase calls are deferred out of the synchronous callback
   * via setTimeout(..., 0) per Supabase Auth guidance.
   */
  useEffect(() => {
    mountedRef.current = true;

    const processAuthSession = async (
      targetSession: Session,
      event: AuthChangeEvent,
      generation: number,
    ) => {
      const userId = targetSession.user.id;

      try {
        const loadedProfile = await loadProfile(userId);

        if (
          !mountedRef.current ||
          authGenerationRef.current !== generation ||
          currentSessionUserIdRef.current !== userId
        ) {
          return;
        }

        if (!loadedProfile) {
          loadedUserIdRef.current = null;
          profileRef.current = null;
          currentSessionUserIdRef.current = null;
          inFlightUserIdRef.current = null;
          setSession(null);
          setProfile(null);

          if (event === 'SIGNED_IN') {
            setError(
              'Your account is inactive or unavailable. Please contact an administrator.',
            );
          }

          try {
            await supabase.auth.signOut();
          } catch (signOutErr) {
            console.error(
              '[auth] Failed to sign out invalid session:',
              signOutErr,
            );
          }

          return;
        }

        loadedUserIdRef.current = userId;
        profileRef.current = loadedProfile;
        inFlightUserIdRef.current = null;
        setSession(targetSession);
        setProfile(loadedProfile);
      } catch (err) {
        console.error(
          '[auth] Unexpected auth state processing error:',
          err,
        );

        if (
          !mountedRef.current ||
          authGenerationRef.current !== generation ||
          currentSessionUserIdRef.current !== userId
        ) {
          return;
        }

        loadedUserIdRef.current = null;
        profileRef.current = null;
        inFlightUserIdRef.current = null;
        setProfile(null);
      } finally {
        if (
          mountedRef.current &&
          authGenerationRef.current === generation
        ) {
          if (inFlightUserIdRef.current === userId) {
            inFlightUserIdRef.current = null;
          }
          setLoading(false);
        }
      }
    };

    /*
     * Listen for authentication changes:
     *
     * - INITIAL_SESSION
     * - SIGNED_IN
     * - SIGNED_OUT
     * - TOKEN_REFRESHED
     * - USER_UPDATED
     * - etc.
     */
    const {
      data: subscription,
    } = supabase.auth.onAuthStateChange(
      (event, newSession) => {
        if (!mountedRef.current) return;

        /*
         * Let signIn() own atomic login + membership validation so
         * intermediate SIGNED_IN/SIGNED_OUT events do not race with it.
         */
        if (signingInRef.current) {
          return;
        }

        if (event === 'PASSWORD_RECOVERY') {
          setIsPasswordRecovery(true);
        } else if (event === 'SIGNED_OUT') {
          setIsPasswordRecovery(false);
        }

        if (!newSession?.user) {
          authGenerationRef.current += 1;
          clearPendingTimers();
          loadedUserIdRef.current = null;
          profileRef.current = null;
          currentSessionUserIdRef.current = null;
          inFlightUserIdRef.current = null;
          setSession(null);
          setProfile(null);
          setIsPasswordRecovery(false);
          setLoading(false);
          return;
        }

        const userId = newSession.user.id;
        const alreadyFetchingSameUser =
          inFlightUserIdRef.current === userId &&
          currentSessionUserIdRef.current === userId;

        if (alreadyFetchingSameUser) {
          setSession(newSession);
          return;
        }

        const generation = ++authGenerationRef.current;
        clearPendingTimers();
        loadedUserIdRef.current = null;
        profileRef.current = null;
        currentSessionUserIdRef.current = userId;
        inFlightUserIdRef.current = userId;
        setProfile(null);
        setLoading(true);
        setSession(newSession);

        // Defer Supabase queries out of the synchronous Auth callback.
        const timerId = window.setTimeout(() => {
          pendingTimersRef.current.delete(timerId);
          if (
            !mountedRef.current ||
            authGenerationRef.current !== generation
          ) {
            return;
          }
          void processAuthSession(newSession, event, generation);
        }, 0);

        pendingTimersRef.current.add(timerId);
      },
    );

    return () => {
      mountedRef.current = false;
      authGenerationRef.current += 1;
      clearPendingTimers();
      inFlightUserIdRef.current = null;
      subscription.subscription.unsubscribe();
    };
  }, [clearPendingTimers, loadProfile]);

  const signIn = useCallback(
    async (
      email: string,
      password: string,
    ) => {
      const generation = ++authGenerationRef.current;
      clearPendingTimers();
      signingInRef.current = true;
      inFlightUserIdRef.current = null;
      setError(null);
      setLoading(true);

      try {
        /*
         * signInWithEmail performs the complete application
         * login validation:
         *
         * Auth account
         * Profile
         * Active profile
         * Valid role
         * Active library membership
         * Correct membership configuration
         */
        const p = await signInWithEmail(
          email,
          password,
        );

        if (
          !mountedRef.current ||
          authGenerationRef.current !== generation
        ) {
          return;
        }

        const {
          data: { session: newSession },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (
          !mountedRef.current ||
          authGenerationRef.current !== generation
        ) {
          return;
        }

        if (sessionError) {
          throw new AuthError(
            'Unable to establish the login session.',
            sessionError.code,
          );
        }

        if (!newSession?.user || newSession.user.id !== p.id) {
          throw new AuthError(
            'Login succeeded but no active session was created.',
          );
        }

        loadedUserIdRef.current = p.id;
        profileRef.current = p;
        currentSessionUserIdRef.current = p.id;
        setProfile(p);
        setSession(newSession);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'An unexpected error occurred during sign in.';

        if (
          mountedRef.current &&
          authGenerationRef.current === generation
        ) {
          setError(message);
          loadedUserIdRef.current = null;
          profileRef.current = null;
          currentSessionUserIdRef.current = null;
          setProfile(null);
          setSession(null);
        }

        /*
         * signInWithEmail already signs out when the
         * account fails application-level validation.
         */
        throw err;
      } finally {
        signingInRef.current = false;
        if (
          mountedRef.current &&
          authGenerationRef.current === generation
        ) {
          setLoading(false);
        }
      }
    },
    [clearPendingTimers],
  );

  const logout = useCallback(
    async () => {
      authGenerationRef.current += 1;
      clearPendingTimers();
      loadedUserIdRef.current = null;
      profileRef.current = null;
      currentSessionUserIdRef.current = null;
      inFlightUserIdRef.current = null;
      setError(null);
      setIsPasswordRecovery(false);

      try {
        await signOut();
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'An error occurred during sign out.';

        setError(message);
      } finally {
        loadedUserIdRef.current = null;
        profileRef.current = null;
        currentSessionUserIdRef.current = null;
        inFlightUserIdRef.current = null;
        setProfile(null);
        setSession(null);
        setLoading(false);
      }
    },
    [clearPendingTimers],
  );

  const value: AuthContextValue = {
    profile,
    session,
    loading,
    error,
    isPasswordRecovery,
    signIn,
    logout,
    clearError,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

// These hooks are intentionally exported beside AuthProvider so consumers
// can share the same context without duplicating authentication state.
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error(
      'useAuth must be used within an AuthProvider',
    );
  }

  return context;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useRole(): RoleId | null {
  const { profile } = useAuth();

  return profile?.role ?? null;
}
