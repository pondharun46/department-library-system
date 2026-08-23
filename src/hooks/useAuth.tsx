import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { signInWithEmail, signOut, fetchProfile } from '@/services/auth';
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

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const clearError = useCallback(() => setError(null), []);

  const loadProfile = useCallback(async (userId: string): Promise<Profile | null> => {
    const p = await fetchProfile(userId);
    setProfile(p);
    return p;
  }, []);

  // Initialize: check for existing session on mount.
  useEffect(() => {
    let mounted = true;

    (async () => {
      const {
        data: { session: existing },
      } = await supabase.auth.getSession();

      if (!mounted) return;
      setSession(existing);

      if (existing?.user) {
        await loadProfile(existing.user.id);
      }

      if (mounted) setLoading(false);
    })();

    // Listen for auth state changes (token refresh, sign out, etc.)
    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      (async () => {
        setSession(newSession);
        if (newSession?.user) {
          await loadProfile(newSession.user.id);
        } else {
          setProfile(null);
        }
      })();
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    setError(null);
    setLoading(true);
    try {
      const p = await signInWithEmail(email, password);
      setProfile(p);
      const {
        data: { session: newSession },
      } = await supabase.auth.getSession();
      setSession(newSession);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'An unexpected error occurred during sign in.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setError(null);
    try {
      await signOut();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'An error occurred during sign out.';
      setError(message);
    } finally {
      setProfile(null);
      setSession(null);
    }
  }, []);

  const value: AuthContextValue = {
    profile,
    session,
    loading,
    error,
    signIn,
    logout,
    clearError,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

export function useRole(): RoleId | null {
  const { profile } = useAuth();
  return profile?.role ?? null;
}
