import { supabase } from '@/lib/supabase';
import { createAuditLog } from '@/services/auditLogs';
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
  invitationLink: string;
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

export interface DeleteMemberResult {
  success: true;
  deletedUser: {
    id: string;
    email: string | null;
    role: string;
  };
  deletedMembershipId: string | null;
}

export type InvitationVerificationType = 'invite' | 'recovery';

export interface ReissueInvitationResult {
  success: true;
  user: {
    id: string;
    email: string;
    fullName: string;
  };
  verificationType: InvitationVerificationType;
  invitationLink: string;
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

export const CLIENT_BATCH_SIZE = 10;
const MAX_SERVER_BATCH_SIZE = 25;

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
  invitationLink?: string;
  cleanupStatus?: 'rolled_back' | 'cleanup_warning';
  cleanupWarning?: string;
  error?: string;
}

export class BulkImportBatchError extends Error {
  readonly isUncertain: boolean;
  readonly wasSubmitted: boolean;
  readonly httpStatus?: number;

  constructor(
    message: string,
    options: {
      isUncertain: boolean;
      wasSubmitted?: boolean;
      httpStatus?: number;
    },
  ) {
    super(message);
    this.name = 'BulkImportBatchError';
    this.isUncertain = options.isUncertain;
    this.wasSubmitted = options.wasSubmitted ?? true;
    this.httpStatus = options.httpStatus;
    Object.setPrototypeOf(this, BulkImportBatchError.prototype);
  }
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

function getInvitationVerificationType(
  value: string,
): InvitationVerificationType | null {
  try {
    const url = new URL(value);
    const [route, query = ''] = url.hash.slice(1).split('?', 2);
    const params = new URLSearchParams(query);
    const tokenHashes = params.getAll('token_hash');
    const types = params.getAll('type');
    const keysAreAllowed = [...params.keys()].every(
      (key) => key === 'token_hash' || key === 'type',
    );

    if (
      route !== 'accept-invitation' ||
      !keysAreAllowed ||
      tokenHashes.length !== 1 ||
      !tokenHashes[0]?.trim() ||
      types.length > 1
    ) {
      return null;
    }

    const rawType = types[0];
    if (rawType === undefined || rawType === 'invite') return 'invite';
    if (rawType === 'recovery') return 'recovery';
    return null;
  } catch {
    return null;
  }
}

function isSecureInvitationLink(value: unknown): value is string {
  if (typeof value !== 'string') return false;

  try {
    const url = new URL(value);
    const secureOrigin =
      url.protocol === 'https:' ||
      (url.protocol === 'http:' &&
        (url.hostname === 'localhost' || url.hostname === '127.0.0.1'));

    return (
      secureOrigin &&
      !url.username &&
      !url.password &&
      !url.search &&
      getInvitationVerificationType(value) !== null
    );
  } catch {
    return false;
  }
}

function invalidBulkImportResponse(message: string): never {
  throw new BulkImportBatchError(message, { isUncertain: true });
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

async function getEdgeFunctionErrorMessage(
  error: unknown,
  fallback: string,
): Promise<string> {
  const context =
    typeof error === 'object' && error !== null
      ? (error as { context?: unknown }).context
      : undefined;
  if (context instanceof Response) {
    try {
      const body = (await context.clone().json()) as {
        error?: unknown;
        cleanupWarning?: unknown;
        rollbackWarning?: unknown;
      };
      const message =
        typeof body.error === 'string' ? body.error.trim() : '';
      const warning = [body.cleanupWarning, body.rollbackWarning]
        .find(
          (value): value is string =>
            typeof value === 'string' && value.trim().length > 0,
        );
      if (message) {
        return warning && !message.includes(warning)
          ? `${message} ${warning}`
          : message;
      }
    } catch {
      // Fall through to the normalized Functions error.
    }
  }
  return normalizeMemberError(error, fallback).message;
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

  await createAuditLog({
    action: 'create_member',
    entity_type: 'member',
    entity_id: (data as { id: string }).id,
    details: { profile_id: profileId, ...input },
  });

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

  await createAuditLog({
    action: 'update_member',
    entity_type: 'member',
    entity_id: memberId,
    details: input,
  });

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

  await createAuditLog({
    action: 'update_profile',
    entity_type: 'profile',
    entity_id: profileId,
    details: input,
  });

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
    throw new Error(
      await getEdgeFunctionErrorMessage(
        error,
        'Unable to change the member status.',
      ),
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

  await createAuditLog({
    action: isActive ? 'activate_member' : 'deactivate_member',
    entity_type: 'profile',
    entity_id: profileId,
    details: { is_active: isActive },
  });

  return result as ManageMemberStatusResult;
}

/**
 * Permanently deletes a non-Administrator member account through the
 * server-side `delete-member` Edge Function and records an audit log.
 */
export async function deleteMember(
  profileId: string,
): Promise<DeleteMemberResult> {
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
      'You must be signed in as the Administrator to delete a member.',
    );
  }

  const trimmedId = profileId.trim();
  if (!trimmedId) {
    throw new Error(
      'A valid member profile is required.',
    );
  }

  const { data, error } =
    await supabase.functions.invoke(
      'delete-member',
      {
        body: {
          profileId: trimmedId,
        },
      },
    );

  if (error) {
    throw new Error(
      await getEdgeFunctionErrorMessage(
        error,
        'Unable to delete the member account.',
      ),
    );
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(
      'The server returned an invalid response.',
    );
  }

  const result = data as Partial<DeleteMemberResult> & {
    error?: unknown;
  };

  if (typeof result.error === 'string' && result.error.trim()) {
    throw new Error(result.error.trim());
  }

  if (result.success !== true || !result.deletedUser?.id) {
    throw new Error(
      'The member account was not deleted successfully.',
    );
  }

  await createAuditLog({
    action: 'delete_member',
    entity_type: 'profile',
    entity_id: trimmedId,
    details: {
      email: result.deletedUser.email ?? null,
      role: result.deletedUser.role,
      deleted_membership_id: result.deletedMembershipId ?? null,
    },
  });

  return result as DeleteMemberResult;
}

/**
 * Generates a fresh one-time account setup link for an existing pending
 * member. The Edge Function checks the target's Auth app_metadata and
 * decides whether an invite or recovery OTP is appropriate.
 */
export async function reissueMemberInvitation(
  profileId: string,
): Promise<ReissueInvitationResult> {
  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();

  if (sessionError) {
    throw normalizeMemberError(
      sessionError,
      'Unable to verify your login session.',
    );
  }

  if (!sessionData.session) {
    throw new Error(
      'You must be signed in as the Administrator to reissue an account setup link.',
    );
  }

  if (!profileId) {
    throw new Error('A valid member profile is required.');
  }

  const { data, error } = await supabase.functions.invoke(
    'reissue-invitation',
    { body: { profileId } },
  );

  if (error) {
    const context = (error as { context?: unknown }).context;
    if (context instanceof Response) {
      let serverMessage = '';
      try {
        const body = (await context.clone().json()) as { error?: unknown };
        if (typeof body.error === 'string' && body.error.trim()) {
          serverMessage = body.error.trim();
        }
      } catch {
        // Use the normalized Functions error when no JSON response is available.
      }
      throw new Error(
        serverMessage ||
          normalizeMemberError(error, 'Unable to generate a new setup link.').message,
      );
    }

    throw normalizeMemberError(error, 'Unable to generate a new setup link.');
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('The server returned an invalid setup-link response.');
  }

  const result = data as Partial<ReissueInvitationResult> & {
    error?: unknown;
  };

  if (typeof result.error === 'string' && result.error.trim()) {
    throw new Error(result.error);
  }

  const verificationType = result.verificationType;
  const invitationLink = result.invitationLink;
  const responseUser = result.user;

  if (
    result.success !== true ||
    !responseUser ||
    responseUser.id !== profileId ||
    typeof responseUser.email !== 'string' ||
    typeof responseUser.fullName !== 'string' ||
    !isSecureInvitationLink(invitationLink) ||
    (verificationType !== 'invite' && verificationType !== 'recovery') ||
    getInvitationVerificationType(invitationLink) !== verificationType
  ) {
    throw new Error(
      'The server returned an invalid or mismatched account setup link.',
    );
  }

  await createAuditLog({
    action: 'reissue_invitation',
    entity_type: 'profile',
    entity_id: profileId,
    details: { verification_type: verificationType },
  });

  return result as ReissueInvitationResult;
}

/**
 * Creates a complete user account through the
 * server-side Supabase Edge Function.
 *
 * The Edge Function is responsible for:
 * - verifying the Administrator
 * - preventing another Administrator
 * - generating a one-time invitation link for the Administrator to share privately
 * - creating the profile
 * - creating the library membership
 * - assigning the correct borrowing limit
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
    throw new Error(
      await getEdgeFunctionErrorMessage(
        error,
        'Unable to create the member account.',
      ),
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
    !isSecureInvitationLink(result.invitationLink) ||
    !result.user ||
    !result.membership
  ) {
    throw new Error(
      'The member account was not created successfully or its invitation link was not generated.',
    );
  }

  await createAuditLog({
    action: 'provision_member',
    entity_type: 'profile',
    entity_id: result.user.id,
    details: {
      email: input.email,
      role: input.role,
      member_id: result.membership?.id ?? null,
      member_code: result.membership?.memberCode ?? null,
    },
  });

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
 * - generate one-time invitation links for the Administrator to share privately
 * - create profiles
 * - create memberships
 * - assign member ID = register number
 * - assign max_books = 2
 */
export async function bulkImportStudents(
  rows: BulkStudentImportRow[],
): Promise<BulkStudentImportResult> {
  let sessionData: Awaited<ReturnType<typeof supabase.auth.getSession>>['data'];
  let sessionError: Awaited<ReturnType<typeof supabase.auth.getSession>>['error'];

  try {
    const sessionResult = await supabase.auth.getSession();
    sessionData = sessionResult.data;
    sessionError = sessionResult.error;
  } catch (cause) {
    throw new BulkImportBatchError(
      normalizeMemberError(
        cause,
        'Unable to verify your login session.',
      ).message,
      { isUncertain: false, wasSubmitted: false, httpStatus: 401 },
    );
  }

  if (sessionError) {
    throw new BulkImportBatchError(
      normalizeMemberError(
        sessionError,
        'Unable to verify your login session.',
      ).message,
      { isUncertain: false, wasSubmitted: false, httpStatus: 401 },
    );
  }

  if (!sessionData.session) {
    throw new BulkImportBatchError(
      'You must be signed in as the Administrator to import students. No request was sent.',
      { isUncertain: false, wasSubmitted: false, httpStatus: 401 },
    );
  }

  if (!Array.isArray(rows) || rows.length === 0) {
    throw new BulkImportBatchError(
      'At least one student row is required. No request was sent.',
      { isUncertain: false, wasSubmitted: false, httpStatus: 400 },
    );
  }

  if (rows.length > MAX_SERVER_BATCH_SIZE) {
    throw new BulkImportBatchError(
      `A single request cannot exceed ${MAX_SERVER_BATCH_SIZE} student rows. No request was sent.`,
      { isUncertain: false, wasSubmitted: false, httpStatus: 400 },
    );
  }

  const expectedByEmail = new Map<string, BulkStudentImportRow>();
  const expectedRegisters = new Set<string>();
  for (const row of rows) {
    const normalizedEmail = row.email.trim().toLowerCase();
    const normalizedRegister = row.registerNumber.trim();

    if (
      !normalizedEmail ||
      !normalizedRegister ||
      expectedByEmail.has(normalizedEmail) ||
      expectedRegisters.has(normalizedRegister)
    ) {
      throw new BulkImportBatchError(
        'This batch contains duplicate or incomplete student identifiers. No request was sent.',
        { isUncertain: false, wasSubmitted: false, httpStatus: 400 },
      );
    }

    expectedByEmail.set(normalizedEmail, row);
    expectedRegisters.add(normalizedRegister);
  }

  const { data, error } = await supabase.functions.invoke(
    'bulk-import-students',
    {
      body: {
        students: rows,
      },
    },
  );

  if (error) {
    const context = (error as { context?: unknown }).context;
    if (context instanceof Response) {
      const status = context.status;
      let serverErrorMessage = '';

      try {
        const parsed = (await context.clone().json()) as {
          error?: unknown;
        };
        if (
          typeof parsed?.error === 'string' &&
          parsed.error.trim()
        ) {
          serverErrorMessage = parsed.error.trim();
        }
      } catch {
        // A gateway timeout or worker termination may not return JSON.
      }

      const definitePreCreationRejection =
        Boolean(serverErrorMessage) &&
        [400, 401, 403, 409, 503].includes(status);

      if (definitePreCreationRejection) {
        throw new BulkImportBatchError(serverErrorMessage, {
          isUncertain: false,
          httpStatus: status,
        });
      }

      throw new BulkImportBatchError(
        serverErrorMessage ||
          `Batch request ended with an uncertain server response (HTTP ${status}). Verify whether accounts in this batch were created before taking further action.`,
        {
          isUncertain: true,
          httpStatus: status,
        },
      );
    }

    const normalized = normalizeMemberError(
      error,
      'Unable to confirm whether this batch succeeded due to a network error.',
    );
    throw new BulkImportBatchError(normalized.message, {
      isUncertain: true,
    });
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    invalidBulkImportResponse(
      'The server returned an invalid bulk-import response. The outcome of this batch could not be confirmed.',
    );
  }

  const result = data as Partial<BulkStudentImportResult> & {
    error?: unknown;
  };

  // The Edge Function returns a top-level error only for a pre-creation
  // validation/duplicate/configuration rejection. It does not enter the
  // provisioning loop for these responses.
  if (typeof result.error === 'string' && result.error.trim()) {
    throw new BulkImportBatchError(result.error.trim(), {
      isUncertain: false,
      httpStatus: 400,
    });
  }

  if (
    typeof result.success !== 'boolean' ||
    typeof result.totalRows !== 'number' ||
    !Number.isInteger(result.totalRows) ||
    typeof result.successCount !== 'number' ||
    !Number.isInteger(result.successCount) ||
    typeof result.failureCount !== 'number' ||
    !Number.isInteger(result.failureCount) ||
    !Array.isArray(result.results)
  ) {
    invalidBulkImportResponse(
      'The server response is incomplete. The outcome of this batch could not be confirmed.',
    );
  }

  if (
    result.totalRows !== rows.length ||
    result.results.length !== rows.length ||
    result.successCount! + result.failureCount! !== rows.length
  ) {
    invalidBulkImportResponse(
      'The server response did not include exactly one result for every submitted student. The outcome of this batch could not be confirmed.',
    );
  }

  const seenEmails = new Set<string>();
  const seenRowNumbers = new Set<number>();
  const resultByEmail = new Map<string, BulkStudentImportRowResult>();
  let actualSuccessCount = 0;
  let actualFailureCount = 0;

  for (const rawRow of result.results) {
    if (!rawRow || typeof rawRow !== 'object') {
      invalidBulkImportResponse(
        'The server returned a malformed student result. The outcome of this batch could not be confirmed.',
      );
    }

    const row = rawRow as BulkStudentImportRowResult;
    const normalizedEmail =
      typeof row.email === 'string' ? row.email.trim().toLowerCase() : '';
    const expectedRow = expectedByEmail.get(normalizedEmail);

    if (
      !expectedRow ||
      seenEmails.has(normalizedEmail) ||
      !Number.isInteger(row.rowNumber) ||
      row.rowNumber < 2 ||
      seenRowNumbers.has(row.rowNumber) ||
      typeof row.success !== 'boolean' ||
      typeof row.fullName !== 'string' ||
      row.fullName.trim() !== expectedRow.fullName.trim() ||
      typeof row.registerNumber !== 'string' ||
      row.registerNumber.trim() !== expectedRow.registerNumber.trim()
    ) {
      invalidBulkImportResponse(
        'The server response did not match the submitted student rows. No invitation links from this batch were displayed.',
      );
    }

    seenEmails.add(normalizedEmail);
    seenRowNumbers.add(row.rowNumber);

    if (row.success) {
      if (
        typeof row.userId !== 'string' ||
        !row.userId.trim() ||
        typeof row.memberId !== 'string' ||
        !row.memberId.trim() ||
        !isSecureInvitationLink(row.invitationLink)
      ) {
        invalidBulkImportResponse(
          'A successful server result was missing a valid invitation link or account identifier. The outcome of this batch could not be confirmed.',
        );
      }
      actualSuccessCount += 1;
    } else {
      if (
        (row.cleanupStatus !== 'rolled_back' &&
          row.cleanupStatus !== 'cleanup_warning') ||
        typeof row.error !== 'string' ||
        !row.error.trim()
      ) {
        invalidBulkImportResponse(
          'A failed server result did not include a reliable cleanup status. The outcome of this batch requires manual review.',
        );
      }
      actualFailureCount += 1;
    }

    resultByEmail.set(normalizedEmail, row);
  }

  if (
    seenEmails.size !== rows.length ||
    actualSuccessCount !== result.successCount ||
    actualFailureCount !== result.failureCount ||
    result.success !== (actualFailureCount === 0)
  ) {
    invalidBulkImportResponse(
      'The server result counts or student identities did not match the submitted batch. The outcome of this batch could not be confirmed.',
    );
  }

  // Return results in the exact submitted row order. The UI must never use
  // a positional fallback to associate a credential with another student.
  const orderedResults = rows.map((row) => {
    const match = resultByEmail.get(row.email.trim().toLowerCase());
    if (!match) {
      invalidBulkImportResponse(
        'A submitted student is missing from the server response. The outcome of this batch could not be confirmed.',
      );
    }
    return match;
  });

  return {
    success: result.success,
    totalRows: result.totalRows,
    successCount: result.successCount,
    failureCount: result.failureCount,
    results: orderedResults,
  };
}