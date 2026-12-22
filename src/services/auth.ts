import { supabase } from '@/lib/supabase';
import type { MembershipType, Profile } from '@/types';

const VALID_ROLES = [
  'admin',
  'hod',
  'librarian',
  'staff',
  'faculty',
  'student',
] as const;

type ValidRole = (typeof VALID_ROLES)[number];

interface LoginMembership {
  id: string;
  profile_id: string;
  member_code: string;
  membership_type: MembershipType;
  max_books: number;
  membership_date: string;
  expiry_date: string | null;
  is_active: boolean;
}

function isValidRole(role: string): role is ValidRole {
  return VALID_ROLES.includes(role as ValidRole);
}

function expectedMaxBooks(role: ValidRole): number {
  return role === 'student' ? 2 : 3;
}

function expectedMembershipType(
  role: ValidRole,
): MembershipType {
  return role;
}

export function getLocalCalendarDate(): string {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
}

/** Validate the complete application account, including its library membership. */
export async function validateActiveAccount(
  userId: string,
): Promise<Profile> {
  const profile = await fetchProfile(userId);

  if (!profile) {
    throw new AuthError(
      'Your account has no profile. Please contact an administrator.',
    );
  }

  if (!profile.is_active) {
    throw new AuthError(
      'Your account has been deactivated. Please contact an administrator.',
    );
  }

  if (!isValidRole(profile.role)) {
    throw new AuthError(
      'Your account has an invalid role. Please contact an administrator.',
    );
  }

  // The system Administrator predates library memberships.
  if (profile.role === 'admin') return profile;

  const membership = await fetchActiveMembership(profile.id);
  if (!membership) {
    throw new AuthError(
      'Your account does not have an active library membership. Please contact an administrator.',
    );
  }

  if (
    membership.membership_type !== expectedMembershipType(profile.role) ||
    membership.max_books !== expectedMaxBooks(profile.role)
  ) {
    throw new AuthError(
      'Your library membership is not configured correctly. Please contact an administrator.',
    );
  }

  if (
    membership.expiry_date &&
    membership.expiry_date < getLocalCalendarDate()
  ) {
    throw new AuthError(
      'Your library membership has expired. Please contact an administrator.',
    );
  }

  return profile;
}

export async function signInWithEmail(
  email: string,
  password: string,
): Promise<Profile> {
  const normalizedEmail = email.trim().toLowerCase();

  const { data, error } =
    await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });

  if (error) {
    throw new AuthError(
      error.message ?? 'Invalid email or password.',
      error.code,
    );
  }

  if (!data.user) {
    throw new AuthError(
      'No user returned from authentication.',
    );
  }

  try {
    return await validateActiveAccount(data.user.id);
  } catch (validationError) {
    // A session was created by Auth; clear it for all validation and lookup failures.
    await supabase.auth.signOut().catch((signOutError) => {
      console.error('[auth] Unable to clear rejected sign-in session:', signOutError);
    });
    throw validationError;
  }
}
/**
 * Send a password recovery email via Supabase Auth.
 *
 * The reset link lands on the app's `#reset-password` hash route (see
 * App.tsx), mirroring the invitation landing route. Errors are mapped to a
 * generic message so the response cannot be used to probe whether an
 * account exists for the supplied email.
 */
export async function sendPasswordResetEmail(email: string): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();

  const { error } = await supabase.auth.resetPasswordForEmail(
    normalizedEmail,
    {
      redirectTo: `${window.location.origin}/#reset-password`,
    },
  );

  if (error) {
    throw new AuthError(
      'Unable to send the password reset email. Please try again later.',
      error.name,
    );
  }
}

/**
 * Set a new password for the currently authenticated user.
 *
 * Intended for the recovery session created when the user follows the
 * password reset email link. Callers are responsible for validating the
 * password (length limits) before invoking this.
 */
export async function updatePassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password });

  if (error) {
    throw new AuthError(error.message, error.name);
  }
}

export async function signOut(): Promise<void> {
  const { error } =
    await supabase.auth.signOut();

  if (error) {
    throw new AuthError(
      error.message,
      error.name,
    );
  }
}

export async function fetchProfile(
  userId: string,
): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    console.error(
      '[auth] Profile query failed:',
      {
        message: error.message,
        details: error.details,
        hint: error.hint,
        code: error.code,
        userId,
      },
    );

    throw new AuthError(
      `Profile query failed: ${error.message}`,
      error.code,
    );
  }

  return (data as Profile | null) ?? null;
}

async function fetchActiveMembership(
  profileId: string,
): Promise<LoginMembership | null> {
  const { data, error } = await supabase
    .from('members')
    .select(
      `
        id,
        profile_id,
        member_code,
        membership_type,
        max_books,
        membership_date,
        expiry_date,
        is_active
      `,
    )
    .eq('profile_id', profileId)
    .eq('is_active', true)
    .maybeSingle();

  if (error) {
    console.error(
      '[auth] Membership query failed:',
      {
        message: error.message,
        details: error.details,
        hint: error.hint,
        code: error.code,
        profileId,
      },
    );

    throw new AuthError(
      `Membership query failed: ${error.message}`,
      error.code,
    );
  }

  return data as LoginMembership | null;
}

export async function getCurrentSession() {
  const { data, error } =
    await supabase.auth.getSession();

  if (error) {
    console.error(
      '[auth] Error getting session:',
      {
        message: error.message,
        status: error.status,
        code: error.code,
      },
    );

    return null;
  }

  return data.session;
}

export class AuthError extends Error {
  readonly code?: string;

  constructor(
    message: string,
    code?: string,
  ) {
    super(message);
    this.name = 'AuthError';
    this.code = code;

    Object.setPrototypeOf(
      this,
      AuthError.prototype,
    );
  }
}
