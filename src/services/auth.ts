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
      'Invalid email or password.',
      error.name,
    );
  }

  if (!data.user) {
    throw new AuthError(
      'No user returned from authentication.',
    );
  }

  const profile = await fetchProfile(data.user.id);

  if (!profile) {
    await supabase.auth.signOut();

    throw new AuthError(
      'Your account has no profile. Please contact an administrator.',
    );
  }

  if (!profile.is_active) {
    await supabase.auth.signOut();

    throw new AuthError(
      'Your account has been deactivated. Please contact an administrator.',
    );
  }

  if (!isValidRole(profile.role)) {
    await supabase.auth.signOut();

    throw new AuthError(
      'Your account has an invalid role. Please contact an administrator.',
    );
  }

  /*
   * Every account that can use the library system must
   * have a valid active library membership.
   *
   * The sole Administrator is the only exception because
   * the existing Administrator was created outside the
   * new Add Member flow.
   */
  if (profile.role !== 'admin') {
    const membership =
      await fetchActiveMembership(profile.id);

    if (!membership) {
      await supabase.auth.signOut();

      throw new AuthError(
        'Your account does not have an active library membership. Please contact an administrator.',
      );
    }

    const expectedType =
      expectedMembershipType(profile.role);

    const expectedBooks =
      expectedMaxBooks(profile.role);

    if (
      membership.membership_type !== expectedType ||
      membership.max_books !== expectedBooks
    ) {
      await supabase.auth.signOut();

      throw new AuthError(
        'Your library membership is not configured correctly. Please contact an administrator.',
      );
    }

    if (membership.expiry_date) {
      const expiryDate = new Date(
        membership.expiry_date,
      );

      if (
        !Number.isNaN(expiryDate.getTime()) &&
        expiryDate < new Date()
      ) {
        await supabase.auth.signOut();

        throw new AuthError(
          'Your library membership has expired. Please contact an administrator.',
        );
      }
    }
  }

  return profile;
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

/*
 * Legacy public student registration.
 *
 * This function is kept temporarily so existing imports
 * do not break while the new Administrator-controlled
 * provisioning flow is being tested.
 *
 * It should NOT be used by the new Member Module.
 */
export interface StudentRegistrationInput {
  fullName: string;
  email: string;
  password: string;
  registerNumber: string;
  department: string;
  year: number;
  section: string;
}

export async function registerStudent(
  input: StudentRegistrationInput,
): Promise<void> {
  const { data, error } =
    await supabase.auth.signUp({
      email: input.email.trim().toLowerCase(),
      password: input.password,
      options: {
        data: {
          full_name: input.fullName.trim(),
          register_number:
            input.registerNumber.trim(),
          department:
            input.department.trim(),
          year: String(input.year),
          section: input.section.trim(),
          role: 'student',
        },
      },
    });

  if (error) {
    throw new AuthError(
      error.message,
      error.name,
    );
  }

  if (!data.user) {
    throw new AuthError(
      'Registration failed. No user was created.',
    );
  }
}