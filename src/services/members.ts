import { supabase } from '@/lib/supabase';
import type {
  Member,
  MemberWriteInput,
  Profile,
  ProfileWithMember,
  ProfileWriteInput,
} from '@/types';

interface MemberProfileRow extends Profile {
  member: Member | Member[] | null;
}

export interface ProvisionMemberInput {
  fullName: string;
  email: string;
  role:
    | 'student'
    | 'faculty'
    | 'staff'
    | 'hod'
    | 'librarian';
  department: string;
  registerNumber?: string;
  year?: number;
  section?: string;
  employeeId?: string;
}

export interface ProvisionMemberResult {
  success: boolean;
  user: {
    id: string;
    email: string;
    role: ProvisionMemberInput['role'];
  };
  membership: {
    id: string;
    memberCode: string;
    membershipType: ProvisionMemberInput['role'];
    maxBooks: number;
    isActive: boolean;
  };
  initialPassword?: string;
  error?: string;
}

export interface ManageMemberStatusResult {
  success: boolean;
  user: {
    id: string;
    isActive: boolean;
  };
  membership: {
    id: string | null;
    isActive: boolean;
  };
}

/**
 * A single student row submitted for bulk import.
 *
 * These values are still untrusted client input.
 * The backend must validate them again before
 * creating any Auth/profile/membership records.
 */
export interface BulkStudentImportRow {
  fullName: string;
  email: string;
  registerNumber: string;
  department: string;
  year: number;
  section: string;
}

/**
 * Result for one row after backend processing.
 */
export interface BulkStudentImportRowResult {
  rowNumber: number;
  success: boolean;
  fullName: string;
  email: string;
  registerNumber: string;
  userId?: string;
  memberId?: string;
  initialPassword?: string;
  error?: string;
}

/**
 * Complete bulk-import response.
 */
export interface BulkStudentImportResult {
  success: boolean;
  totalRows: number;
  successCount: number;
  failureCount: number;
  results: BulkStudentImportRowResult[];
  error?: string;
}

function normalizeMemberError(
  error: unknown,
  fallback: string,
): Error {
  const details =
    typeof error === 'object' && error !== null
      ? (error as Record<string, unknown>)
      : {};

  const rawMessage =
    typeof details.message === 'string'
      ? details.message
      : '';

  const message = rawMessage.toLowerCase();

  const code =
    typeof details.code === 'string'
      ? details.code
      : '';

  if (
    code === '23505' ||
    message.includes('duplicate') ||
    message.includes('unique')
  ) {
    if (message.includes('member_code')) {
      return new Error(
        'That member code is already in use.',
      );
    }

    if (message.includes('register_number')) {
      return new Error(
        'That register number is already in use.',
      );
    }

    if (message.includes('employee_id')) {
      return new Error(
        'That Employee ID is already in use.',
      );
    }

    if (message.includes('email')) {
      return new Error(
        'That email address is already in use.',
      );
    }

    return new Error(
      'This member record already exists.',
    );
  }

  if (
    code === '23514' ||
    message.includes('check constraint')
  ) {
    return new Error(
      'Check the membership type, dates, and maximum books value.',
    );
  }

  if (
    code === '42501' ||
    message.includes('row-level security') ||
    message.includes('permission') ||
    message.includes('not allowed')
  ) {
    return new Error(
      'You do not have permission to change this member record.',
    );
  }

  if (code === 'PGRST116') {
    return new Error(
      'The requested member record was not found.',
    );
  }

  if (
    message.includes('failed to fetch') ||
    message.includes('network') ||
    message.includes('fetch failed')
  ) {
    return new Error(
      'Unable to reach the member database. Check your connection and try again.',
    );
  }

  if (
    message.includes('jwt') ||
    message.includes('unauthorized') ||
    message.includes('authentication required')
  ) {
    return new Error(
      'Your session has expired. Please sign in again.',
    );
  }

  return new Error(fallback);
}

export async function getMembers(): Promise<
  ProfileWithMember[]
> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*, member:members(*)')
    .order('created_at', {
      ascending: false,
    });

  if (error) {
    throw normalizeMemberError(
      error,
      'Unable to load members.',
    );
  }

  return (
    (data as unknown as MemberProfileRow[]) ?? []
  ).map((profile) => ({
    ...profile,
    member: Array.isArray(profile.member)
      ? profile.member[0] ?? null
      : profile.member,
  }));
}

export async function createMemberRecord(
  profileId: string,
  input: MemberWriteInput,
) {
  const { data, error } = await supabase
    .from('members')
    .insert([
      {
        profile_id: profileId,
        ...input,
      },
    ])
    .select()
    .single();

  if (error) {
    throw normalizeMemberError(
      error,
      'Unable to create the membership.',
    );
  }

  return data;
}

export async function updateMemberRecord(
  memberId: string,
  input: Partial<MemberWriteInput>,
) {
  const { data, error } = await supabase
    .from('members')
    .update(input)
    .eq('id', memberId)
    .select()
    .single();

  if (error) {
    throw normalizeMemberError(
      error,
      'Unable to update the membership.',
    );
  }

  return data;
}

export async function updateProfileRecord(
  profileId: string,
  input: Partial<ProfileWriteInput>,
) {
  const { data, error } = await supabase
    .from('profiles')
    .update(input)
    .eq('id', profileId)
    .select()
    .single();

  if (error) {
    throw normalizeMemberError(
      error,
      'Unable to update the profile.',
    );
  }

  return data;
}

/**
 * Changes the user's active/inactive status through the
 * server-side member-management Edge Function.
 *
 * The server is responsible for:
 * - verifying the current Administrator
 * - protecting the sole Administrator
 * - changing the Auth account status
 * - changing the profile status
 * - changing the library membership status
 * - preserving existing loans, fines, reservations,
 *   and historical records
 */
export async function setMemberActiveStatus(
  profileId: string,
  isActive: boolean,
): Promise<ManageMemberStatusResult> {
  const {
    data: sessionData,
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError) {
    throw normalizeMemberError(
      sessionError,
      'Unable to verify your login session.',
    );
  }

  if (!sessionData.session) {
    throw new Error(
      'You must be signed in as the Administrator to change member status.',
    );
  }

  if (!profileId) {
    throw new Error(
      'A valid member profile is required.',
    );
  }

  const { data, error } =
    await supabase.functions.invoke(
      'manage-member-status',
      {
        body: {
          profileId,
          isActive,
        },
      },
    );

  if (error) {
    throw normalizeMemberError(
      error,
      'Unable to change the member status.',
    );
  }

  if (
    !data ||
    typeof data !== 'object'
  ) {
    throw new Error(
      'The server returned an invalid response.',
    );
  }

  const result =
    data as Partial<ManageMemberStatusResult> & {
      error?: unknown;
    };

  if (
    typeof result.error === 'string' &&
    result.error.trim()
  ) {
    throw new Error(result.error);
  }

  if (
    result.success !== true ||
    !result.user ||
    !result.membership
  ) {
    throw new Error(
      'The member status was not changed successfully.',
    );
  }

  return result as ManageMemberStatusResult;
}

/**
 * Creates a complete user account through the
 * server-side Supabase Edge Function.
 *
 * The Edge Function is responsible for:
 * - verifying the Administrator
 * - preventing another Administrator
 * - creating the Auth account
 * - creating the profile
 * - creating the library membership
 * - assigning the correct borrowing limit
 * - assigning the initial password
 */
export async function provisionMember(
  input: ProvisionMemberInput,
): Promise<ProvisionMemberResult> {
  const {
    data: sessionData,
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError) {
    throw normalizeMemberError(
      sessionError,
      'Unable to verify your login session.',
    );
  }

  if (!sessionData.session) {
    throw new Error(
      'You must be signed in as the Administrator to create a member.',
    );
  }

  const { data, error } =
    await supabase.functions.invoke(
      'provision-member',
      {
        body: input,
      },
    );

  if (error) {
    throw normalizeMemberError(
      error,
      'Unable to create the member account.',
    );
  }

  if (
    !data ||
    typeof data !== 'object'
  ) {
    throw new Error(
      'The server returned an invalid response.',
    );
  }

  const result =
    data as Partial<ProvisionMemberResult> & {
      error?: unknown;
    };

  if (
    typeof result.error === 'string' &&
    result.error.trim()
  ) {
    throw new Error(result.error);
  }

  if (
    result.success !== true ||
    !result.user ||
    !result.membership
  ) {
    throw new Error(
      'The member account was not created successfully.',
    );
  }

  return result as ProvisionMemberResult;
}

/**
 * Imports multiple students through the secure
 * server-side Edge Function.
 *
 * IMPORTANT:
 * The browser performs basic validation for UX,
 * but the backend MUST perform complete validation
 * again because this function receives untrusted input.
 *
 * The backend will:
 * - verify the active Administrator
 * - validate every student
 * - check duplicates
 * - create Auth users
 * - create profiles
 * - create memberships
 * - assign member ID = register number
 * - assign max_books = 2
 * - assign the initial password = 123
 * - preserve the plaintext password only in the
 *   immediate response and never store it in the DB
 */
export async function bulkImportStudents(
  rows: BulkStudentImportRow[],
): Promise<BulkStudentImportResult> {
  const {
    data: sessionData,
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError) {
    throw normalizeMemberError(
      sessionError,
      'Unable to verify your login session.',
    );
  }

  if (!sessionData.session) {
    throw new Error(
      'You must be signed in as the Administrator to import students.',
    );
  }

  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error(
      'At least one student row is required.',
    );
  }

  const { data, error } =
    await supabase.functions.invoke(
      'bulk-import-students',
      {
        body: {
          students: rows,
        },
      },
    );

  if (error) {
    throw normalizeMemberError(
      error,
      'Unable to import students.',
    );
  }

  if (
    !data ||
    typeof data !== 'object'
  ) {
    throw new Error(
      'The server returned an invalid bulk-import response.',
    );
  }

  const result =
    data as Partial<BulkStudentImportResult> & {
      error?: unknown;
    };

  if (
    typeof result.error === 'string' &&
    result.error.trim()
  ) {
    throw new Error(result.error);
  }

  if (
    typeof result.success !== 'boolean' ||
    typeof result.totalRows !== 'number' ||
    typeof result.successCount !== 'number' ||
    typeof result.failureCount !== 'number' ||
    !Array.isArray(result.results)
  ) {
    throw new Error(
      'The server returned an invalid bulk-import result.',
    );
  }

  return result as BulkStudentImportResult;
}