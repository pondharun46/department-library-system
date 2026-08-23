import { supabase } from '@/lib/supabase';
import type { Profile } from '@/types';

/**
 * Authentication service — the single layer that talks to Supabase Auth
 * and the profiles table. Components and pages consume these functions
 * via the AuthProvider context, never calling Supabase directly.
 */

export async function signInWithEmail(email: string, password: string): Promise<Profile> {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    throw new AuthError(error.message, error.name);
  }
  if (!data.user) {
    throw new AuthError('No user returned from authentication.');
  }

  const profile = await fetchProfile(data.user.id);
  if (!profile) {
    // The user authenticated but has no profile row — sign them out so
    // they're not left in a half-authenticated state.
    await supabase.auth.signOut();
    throw new AuthError('Your account has no profile. Please contact an administrator.');
  }
  if (!profile.is_active) {
    await supabase.auth.signOut();
    throw new AuthError('Your account has been deactivated. Please contact an administrator.');
  }

  return profile;
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new AuthError(error.message, error.name);
  }
}

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    console.error('[auth] Error fetching profile:', error.message);
    return null;
  }
  return data as Profile | null;
}

export async function getCurrentSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    console.error('[auth] Error getting session:', error.message);
    return null;
  }
  return data.session;
}

/**
 * Custom error class so the UI can distinguish auth errors from
 * unexpected runtime errors.
 */
export class AuthError extends Error {
  readonly code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
  }
}
