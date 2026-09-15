import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import {
  signInWithEmail,
  signOut,
  fetchProfile,
  AuthError,
} from '@/services/auth';
import type { Profile, RoleId } from '@/types';

interface AuthContextValue {
  profile: Profile | null;
  session: Session | null;
  loading: boolean;
  error: string | null;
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

  const clearError = useCallback(
    () => setError(null),
    [],
  );

  const loadProfile = useCallback(
    async (
      userId: string,
    ): Promise<Profile | null> => {
      try {
        const p = await fetchProfile(userId);

        if (!p) {
          setProfile(null);
          return null;
        }

        if (!p.is_active) {
          setProfile(null);
          return null;
        }

        setProfile(p);
        return p;
      } catch (err) {
        console.error(
          '[auth] Failed to load profile:',
          err,
        );

        setProfile(null);
        return null;
      }
    },
    [],
  );

  /*
   * Initialize authentication state.
   *
   * An existing Supabase session is not automatically
   * considered a valid application login.
   *
   * The profile must still exist and be active.
   */
  useEffect(() => {
    let mounted = true;

    const initializeAuth = async () => {
      try {
        const {
          data: { session: existingSession },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (!mounted) return;

        if (sessionError) {
          console.error(
            '[auth] Session initialization failed:',
            sessionError,
          );

          setSession(null);
          setProfile(null);
          return;
        }

        if (!existingSession?.user) {
          setSession(null);
          setProfile(null);
          return;
        }

        const existingProfile =
          await loadProfile(
            existingSession.user.id,
          );

        if (!mounted) return;

        if (!existingProfile) {
          await supabase.auth.signOut();

          if (!mounted) return;

          setSession(null);
          setProfile(null);
          return;
        }

        setSession(existingSession);
      } catch (err) {
        console.error(
          '[auth] Authentication initialization error:',
          err,
        );

        if (!mounted) return;

        setSession(null);
        setProfile(null);
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    void initializeAuth();

    /*
     * Listen for authentication changes:
     *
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
        if (!mounted) return;

        if (!newSession?.user) {
          setSession(null);
          setProfile(null);
          setLoading(false);
          return;
        }

        /*
         * Do not perform complicated Supabase requests
         * directly inside the synchronous auth callback.
         */
        setSession(newSession);

        void (async () => {
          const loadedProfile =
            await loadProfile(
              newSession.user.id,
            );

          if (!mounted) return;

          if (!loadedProfile) {
            await supabase.auth.signOut();

            if (!mounted) return;

            setSession(null);
            setProfile(null);

            if (event === 'SIGNED_IN') {
              setError(
                'Your account is inactive or unavailable. Please contact an administrator.',
              );
            }
          }

          setLoading(false);
        })();
      },
    );

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = useCallback(
    async (
      email: string,
      password: string,
    ) => {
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

        setProfile(p);

        const {
          data: { session: newSession },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError) {
          throw new AuthError(
            'Unable to establish the login session.',
            sessionError.code,
          );
        }

        if (!newSession?.user) {
          throw new AuthError(
            'Login succeeded but no active session was created.',
          );
        }

        setSession(newSession);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'An unexpected error occurred during sign in.';

        setError(message);
        setProfile(null);
        setSession(null);

        /*
         * signInWithEmail already signs out when the
         * account fails application-level validation.
         */
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const logout = useCallback(
    async () => {
      setError(null);

      try {
        await signOut();
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'An error occurred during sign out.';

        setError(message);
      } finally {
        setProfile(null);
        setSession(null);
      }
    },
    [],
  );

  const value: AuthContextValue = {
    profile,
    session,
    loading,
    error,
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

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error(
      'useAuth must be used within an AuthProvider',
    );
  }

  return context;
}

export function useRole(): RoleId | null {
  const { profile } = useAuth();

  return profile?.role ?? null;
}