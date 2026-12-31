import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
   Users,
  Eye,
  Pencil,
  UserPlus,
  RefreshCw,
  Trash2,
  KeyRound,
  X,
  BookOpen,
  UserX,
  UserCheck,
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Clock,
  Copy,
  Check,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Spinner } from '@/components/ui/Spinner';
import { TableSkeleton } from '@/components/ui/TableSkeleton';
import { useAuth } from '@/hooks/useAuth';
import { downloadCsv, parseCsvLines } from '@/lib/csv';
import { getRoleLabel, canManageMembership as canManageMembershipPermission } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';
import {
  getMembers,
  createMemberRecord,
  updateMemberRecord,
  updateProfileRecord,
  provisionMember,
  setMemberActiveStatus,
  deleteMember,
  bulkImportStudents,
  CLIENT_BATCH_SIZE,
  BulkImportBatchError,
  type ProvisionMemberInput,
} from '@/services/members';
import { createAuditLog } from '@/services/auditLogs';
import type {
  ProfileWithMember,
  MemberWriteInput,
  ProfileWriteInput,
  RoleId,
} from '@/types';

interface MembersListFilters {
  query: string;
  role: RoleId | '';
  memberStatus: 'all' | 'member' | 'not_member';
  status: 'all' | 'active' | 'inactive';
}

interface BulkStudentRow {
  rowNumber: number;
  fullName: string;
  email: string;
  registerNumber: string;
  department: string;
  year: number | null;
  section: string;
  dateOfBirth: string;
  rollNo: string;
  errors: string[];
}

const initialFilters: MembersListFilters = {
  query: '',
  role: '',
  memberStatus: 'all',
  status: 'all',
};

const REQUIRED_CSV_HEADERS = [
  'Full Name',
  'College Email',
  'Register Number',
  'Department',
  'Year',
  'Section',
  'Date of Birth',
];

function parseDobToDdmmyyyy(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // YYYY-MM-DD (HTML <input type="date"> / ISO)
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const [, yyyy, mm, dd] = isoMatch;
    return `${dd}${mm}${yyyy}`;
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const [, dd, mm, yyyy] = dmyMatch;
    return `${dd}${mm}${yyyy}`;
  }

  // DDMMYYYY
  const compactMatch = /^(\d{8})$/.exec(trimmed);
  if (compactMatch) {
    return compactMatch[1];
  }

  return null;
}

interface PendingInvitation {
  fullName: string;
  email: string;
  invitationLink: string;
  verificationType?: 'invite' | 'recovery';
  purpose?: 'created' | 'reissued';
}

async function copyInvitationLink(link: string): Promise<void> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(link);
      return;
    }
  } catch {
    // Fall back to the temporary textarea copy method below.
  }

  const textarea = document.createElement('textarea');
  textarea.value = link;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  textarea.remove();

  if (!copied) {
    throw new Error('Copy is unavailable. Reveal the link and copy it manually.');
  }
}

export function MembersPage() {
  const { profile: currentUser } = useAuth();

  const [allProfiles, setAllProfiles] = useState<ProfileWithMember[]>([]);
  const [filters, setFilters] =
    useState<MembersListFilters>(initialFilters);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [selectedProfile, setSelectedProfile] =
    useState<ProfileWithMember | null>(null);

  const [editingProfile, setEditingProfile] =
    useState<ProfileWithMember | null>(null);

  const [managingMember, setManagingMember] =
    useState<ProfileWithMember | null>(null);

  const [changingPasswordProfile, setChangingPasswordProfile] =
    useState<ProfileWithMember | null>(null);

  const [showAddMember, setShowAddMember] = useState(false);
  const [pendingInvitation, setPendingInvitation] =
    useState<PendingInvitation | null>(null);

  const [showBulkImport, setShowBulkImport] =
    useState(false);

  const [changingStatusProfileId, setChangingStatusProfileId] =
    useState<string | null>(null);
  const [deletingMemberProfileId, setDeletingMemberProfileId] =
    useState<string | null>(null);

  const [selectedMemberIds, setSelectedMemberIds] = useState<Set<string>>(
    new Set(),
  );
  const [bulkProcessing, setBulkProcessing] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{
    current: number;
    total: number;
    action: string;
  } | null>(null);
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] =
    useState(false);
  const [bulkForceDelete, setBulkForceDelete] = useState(false);

  const canManageMembership = currentUser
    ? canManageMembershipPermission(currentUser.role)
    : false;

  const canCreateMembers = currentUser?.role === 'admin';
  const canEditProfiles = currentUser?.role === 'admin';
  const canManageAccountStatus = currentUser?.role === 'admin';

  const hideCheckboxColumn = currentUser?.role === 'hod' || currentUser?.role === 'librarian';

  if (currentUser?.role === 'faculty') {
    return (
      <div className="space-y-6">
        <EmptyState
          icon={AlertCircle}
          title="Access Denied"
          description="You do not have permission to view members."
        />
      </div>
    );
  }

  if (currentUser?.role === 'student') {
    return (
      <div className="space-y-6">
        <EmptyState
          icon={AlertCircle}
          title="Access Denied"
          description="You do not have permission to view members."
        />
      </div>
    );
  }

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const data = await getMembers();

      setAllProfiles(data);

      setSelectedProfile((current) =>
        current
          ? data.find((p) => p.id === current.id) ?? null
          : null,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to load members.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const showSuccess = (message: string) => {
    setError('');
    setNotice(message);
  };

  const handleMemberStatusChange = async (
    profile: ProfileWithMember,
  ) => {
    if (!canManageAccountStatus) {
      setError(
        'Only the Administrator can activate or deactivate accounts.',
      );
      return;
    }

    if (profile.role === 'admin') {
      setError(
        'The sole Administrator cannot be deactivated or changed.',
      );
      return;
    }

    const nextStatus = !profile.is_active;

    const confirmationMessage = nextStatus
      ? `Reactivate ${profile.full_name || profile.email}? This will allow the user to log in again and restore the library membership to active status.`
      : `Deactivate ${profile.full_name || profile.email}? This will block login and deactivate the user's library membership. Existing loans, fines, reservations, and history will be preserved.`;

    const confirmed = window.confirm(
      confirmationMessage,
    );

    if (!confirmed) {
      return;
    }

    setChangingStatusProfileId(profile.id);
    setError('');
    setNotice('');

    try {
      await setMemberActiveStatus(
        profile.id,
        nextStatus,
      );

      showSuccess(
        nextStatus
          ? `${profile.full_name || profile.email} was reactivated successfully.`
          : `${profile.full_name || profile.email} was deactivated successfully.`,
      );

      await loadData();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to change the member status.',
      );
    } finally {
      setChangingStatusProfileId(null);
    }
  };

  const handleDeleteMember = async (
    profile: ProfileWithMember,
  ) => {
    if (!canManageAccountStatus) {
      setError('Only the Administrator can delete member accounts.');
      return;
    }

    if (profile.role === 'admin') {
      setError('The sole Administrator cannot be deleted.');
      return;
    }

    const confirmed = window.confirm(
      `Delete ${profile.full_name || profile.email}?\nThis permanently removes the user account, library membership, all loan history, reservations, fines, notifications, and audit records. This action cannot be undone.`,
    );
    if (!confirmed) {
      return;
    }

    setDeletingMemberProfileId(profile.id);
    setError('');
    setNotice('');

    try {
      await deleteMember(profile.id, false);
      setSelectedProfile((current) =>
        current?.id === profile.id ? null : current,
      );
      showSuccess(
        `${profile.full_name || profile.email} was deleted successfully.`,
      );
      await loadData();
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : 'Unable to delete the member account.';

      // If the edge function reports active loans, offer force deletion.
      if (
        typeof message === 'string' &&
        message.toLowerCase().includes('active or overdue loans')
      ) {
        const forceConfirmed = window.confirm(
          `${profile.full_name || profile.email} has active or overdue loans.\n\nForce delete? This will permanently delete all loan history including active loans.\nThis action cannot be undone.`,
        );
        if (forceConfirmed) {
          try {
            await deleteMember(profile.id, true);
            setSelectedProfile((current) =>
              current?.id === profile.id ? null : current,
            );
            showSuccess(
              `${profile.full_name || profile.email} was deleted successfully (forced).`,
            );
            await loadData();
          } catch (forceCause) {
            setError(
              forceCause instanceof Error
                ? forceCause.message
                : 'Unable to delete the member account.',
            );
          }
        }
        setDeletingMemberProfileId(null);
        return;
      }

      setError(message);
    } finally {
      setDeletingMemberProfileId(null);
    }
  };

  const clearSelection = () => {
    setSelectedMemberIds(new Set());
  };

  const handleBulkMakeActive = async () => {
    const selected = profiles.filter((p) =>
      selectedMemberIds.has(p.id),
    );

    if (selected.length === 0) return;

    const confirmed = window.confirm(
      `Activate ${selected.length} selected member${
        selected.length === 1 ? '' : 's'
      }?\nThis will restore login access and reactivate library memberships.\nThis action cannot be undone.`,
    );
    if (!confirmed) return;

    setBulkProcessing(true);
    setBulkProgress({ current: 0, total: selected.length, action: 'Activating' });
    setError('');
    setNotice('');

    const results: { id: string; name: string; success: boolean; error?: string }[] = [];

    for (const p of selected) {
      try {
        await setMemberActiveStatus(p.id, true);
        results.push({ id: p.id, name: p.full_name || p.email, success: true });
      } catch (cause) {
        results.push({
          id: p.id,
          name: p.full_name || p.email,
          success: false,
          error: cause instanceof Error ? cause.message : 'Unable to activate.',
        });
      }
      setBulkProgress((prev) => (prev ? { ...prev, current: prev.current + 1 } : prev));
    }

    setBulkProcessing(false);
    setBulkProgress(null);
    clearSelection();

    const succeeded = results.filter((r) => r.success).length;
    const failed = results.filter((r) => !r.success).length;

    if (failed === 0) {
      showSuccess(`Activated ${succeeded} member${succeeded === 1 ? '' : 's'} successfully.`);
    } else {
      const failedNames = results.filter((r) => !r.success).map((r) => r.name).join(', ');
      setError(
        `Activated ${succeeded} member${succeeded === 1 ? '' : 's'}. Failed to activate ${failed}: ${failedNames}.`,
      );
    }

    await loadData();
  };

  const handleBulkMakeInactive = async () => {
    const selected = profiles.filter((p) =>
      selectedMemberIds.has(p.id),
    );

    if (selected.length === 0) return;

    const confirmed = window.confirm(
      `Deactivate ${selected.length} selected member${
        selected.length === 1 ? '' : 's'
      }?\nThis will block login and deactivate library memberships. Existing loans, fines, reservations, and history will be preserved.\nThis action cannot be undone.`,
    );
    if (!confirmed) return;

    setBulkProcessing(true);
    setBulkProgress({ current: 0, total: selected.length, action: 'Deactivating' });
    setError('');
    setNotice('');

    const results: { id: string; name: string; success: boolean; error?: string }[] = [];

    for (const p of selected) {
      try {
        await setMemberActiveStatus(p.id, false);
        results.push({ id: p.id, name: p.full_name || p.email, success: true });
      } catch (cause) {
        results.push({
          id: p.id,
          name: p.full_name || p.email,
          success: false,
          error: cause instanceof Error ? cause.message : 'Unable to deactivate.',
        });
      }
      setBulkProgress((prev) => (prev ? { ...prev, current: prev.current + 1 } : prev));
    }

    setBulkProcessing(false);
    setBulkProgress(null);
    clearSelection();

    const succeeded = results.filter((r) => r.success).length;
    const failed = results.filter((r) => !r.success).length;

    if (failed === 0) {
      showSuccess(`Deactivated ${succeeded} member${succeeded === 1 ? '' : 's'} successfully.`);
    } else {
      const failedNames = results.filter((r) => !r.success).map((r) => r.name).join(', ');
      setError(
        `Deactivated ${succeeded} member${succeeded === 1 ? '' : 's'}. Failed to deactivate ${failed}: ${failedNames}.`,
      );
    }

    await loadData();
  };

  const handleBulkDeleteSelected = () => {
    const selected = profiles.filter((p) =>
      selectedMemberIds.has(p.id),
    );

    if (selected.length === 0) return;

    setShowBulkDeleteConfirm(true);
  };

  const handleConfirmBulkDelete = async () => {
    const selected = profiles.filter((p) =>
      selectedMemberIds.has(p.id),
    );

    if (selected.length === 0) {
      setShowBulkDeleteConfirm(false);
      return;
    }

    setShowBulkDeleteConfirm(false);
    setBulkProcessing(true);
    setBulkProgress({
      current: 0,
      total: selected.length,
      action: 'Deleting',
    });
    setError('');
    setNotice('');

    const results: { id: string; name: string; success: boolean; error?: string }[] = [];

    for (const p of selected) {
      try {
        await deleteMember(p.id, bulkForceDelete);
        results.push({ id: p.id, name: p.full_name || p.email, success: true });
      } catch (cause) {
        results.push({
          id: p.id,
          name: p.full_name || p.email,
          success: false,
          error: cause instanceof Error ? cause.message : 'Unable to delete.',
        });
      }
      setBulkProgress((prev) => (prev ? { ...prev, current: prev.current + 1 } : prev));
    }

    setBulkProcessing(false);
    setBulkProgress(null);
    clearSelection();
    setBulkForceDelete(false);

    const succeeded = results.filter((r) => r.success).length;
    const failed = results.filter((r) => !r.success).length;

    if (failed === 0) {
      showSuccess(`Deleted ${succeeded} member${succeeded === 1 ? '' : 's'} successfully.`);
    } else {
      const failedNames = results.filter((r) => !r.success).map((r) => r.name).join(', ');
      setError(
        `Deleted ${succeeded} member${succeeded === 1 ? '' : 's'}. Failed to delete ${failed}: ${failedNames}.`,
      );
    }

    await loadData();
  };

  const profiles = useMemo(() => {
    return allProfiles.filter((p) => {
      const q = filters.query.toLowerCase();

      const matchesQuery =
        !q ||
        p.full_name.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.department?.toLowerCase().includes(q) ||
        p.employee_id?.toLowerCase().includes(q) ||
        p.member?.member_code.toLowerCase().includes(q) ||
        p.register_number?.toLowerCase().includes(q) ||
        p.roll_no?.toLowerCase().includes(q);

      const matchesRole =
        !filters.role || p.role === filters.role;

      const matchesMemberStatus =
        filters.memberStatus === 'all' ||
        (filters.memberStatus === 'member' &&
          Boolean(p.member)) ||
        (filters.memberStatus === 'not_member' &&
          !p.member);

      const matchesStatus =
        filters.status === 'all' ||
        (filters.status === 'active' &&
          p.is_active === true) ||
        (filters.status === 'inactive' &&
          p.is_active === false);

      return (
        matchesQuery &&
        matchesRole &&
        matchesMemberStatus &&
        matchesStatus
      );
    });
  }, [allProfiles, filters]);

  const selectableCount = profiles.filter(
    (p) => p.role !== 'admin' && p.id !== currentUser?.id,
  ).length;

  function handleExportMembers() {
    if (profiles.length === 0) {
      return;
    }

    const filename = downloadCsv(
      'members',
      [
        'Full Name',
        'Email',
        'Role',
        'Department',
        'Register Number',
        'Employee ID',
        'Roll Number',
        'Year',
        'Section',
        'Phone',
        'Account Status',
        'Member Code',
        'Membership Type',
        'Membership Status',
        'Max Books',
        'Membership Date',
        'Expiry Date',
      ],
      profiles.map((p) => [
        p.full_name,
        p.email,
        getRoleLabel(p.role),
        p.department,
        p.register_number,
        p.employee_id,
        p.roll_no,
        p.year,
        p.section,
        p.phone,
        p.is_active ? 'Active' : 'Inactive',
        p.member?.member_code,
        p.member?.membership_type,
        p.member
          ? p.member.is_active
            ? 'Active'
            : 'Inactive'
          : 'Not a member',
        p.member?.max_books,
        p.member?.membership_date,
        p.member?.expiry_date,
      ]),
    );

    showSuccess(
      `Exported ${profiles.length} row${
        profiles.length === 1 ? '' : 's'
      } to CSV (${filename}).`,
    );

    void createAuditLog({
      action: 'export_csv',
      entity_type: 'member',
      entity_id: null,
      details: {
        filename,
        row_count: profiles.length,
        filters: { ...filters },
      },
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-ink-primary sm:text-3xl">
            Members
          </h2>

          <p className="mt-1 text-sm text-ink-secondary">
            Manage users, library memberships, profiles, and account status.
          </p>
        </div>
      </div>

      {notice && (
        <Feedback
          tone="success"
          message={notice}
          onDismiss={() => setNotice('')}
        />
      )}

      {error && (
        <Feedback
          tone="error"
          message={error}
          onDismiss={() => setError('')}
        />
      )}

      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_13rem_11rem_11rem_auto]">
            <input
              className="input"
              value={filters.query}
              onChange={(e) => {
                setFilters((v) => ({
                  ...v,
                  query: e.target.value,
                }));
                clearSelection();
              }}
              placeholder="Search name, email, or ID"
              aria-label="Search members"
            />

            <select
              className="input"
              value={filters.role}
              onChange={(e) => {
                setFilters((v) => ({
                  ...v,
                  role: e.target.value as RoleId | '',
                }));
                clearSelection();
              }}
              aria-label="Filter by role"
            >
              <option value="">All roles</option>
              <option value="student">Student</option>
              <option value="faculty">Faculty</option>
              <option value="staff">Staff</option>
              <option value="librarian">Librarian</option>
              <option value="hod">HOD</option>
              <option value="admin">Admin</option>
            </select>

            <select
              className="input"
              value={filters.memberStatus}
              onChange={(e) => {
                setFilters((v) => ({
                  ...v,
                  memberStatus:
                    e.target.value as MembersListFilters['memberStatus'],
                }));
                clearSelection();
              }}
              aria-label="Filter by membership status"
            >
              <option value="all">All statuses</option>
              <option value="member">Library Member</option>
              <option value="not_member">Not a Member</option>
            </select>

            <select
              className="input"
              value={filters.status}
              onChange={(e) => {
                setFilters((v) => ({
                  ...v,
                  status:
                    e.target.value as MembersListFilters['status'],
                }));
                clearSelection();
              }}
              aria-label="Filter by account status"
            >
              <option value="all">All account statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>

            <Button
              variant="secondary"
              onClick={() => void loadData()}
              aria-label="Refresh members"
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>

      {selectedMemberIds.size > 0 && canManageAccountStatus && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-brand-primary/20 bg-status-available-bg px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-primary-900">
              {selectedMemberIds.size} member{selectedMemberIds.size === 1 ? '' : 's'} selected
            </span>
            <Button
              size="sm"
              variant="secondary"
              onClick={clearSelection}
              disabled={bulkProcessing}
            >
              Clear selection
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={handleBulkMakeActive}
              disabled={bulkProcessing}
            >
              {bulkProgress?.action === 'Activating' ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  Activating...
                </>
              ) : (
                <>
                  <UserCheck className="h-3.5 w-3.5" />
                  Make Active
                </>
              )}
            </Button>
            <Button
              size="sm"
              onClick={handleBulkMakeInactive}
              disabled={bulkProcessing}
            >
              {bulkProgress?.action === 'Deactivating' ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  Deactivating...
                </>
              ) : (
                <>
                  <UserX className="h-3.5 w-3.5" />
                  Make Inactive
                </>
              )}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={handleBulkDeleteSelected}
              disabled={bulkProcessing}
            >
              {bulkProgress?.action === 'Deleting' ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  Deleting...
                </>
              ) : (
                <>
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Selected
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      <Card>
        <CardHeader
          title="Users & Members"
          subtitle={`${profiles.length} ${
            profiles.length === 1 ? 'user' : 'users'
          } found`}
          action={
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={handleExportMembers}
                disabled={loading || profiles.length === 0}
              >
                <Download className="h-4 w-4" />
                Export CSV
              </Button>

              {canCreateMembers && (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setError('');
                      setNotice('');
                      setShowBulkImport(true);
                    }}
                  >
                    <Upload className="h-4 w-4" />
                    Bulk Import Students
                  </Button>

                  <Button
                    size="sm"
                    onClick={() => {
                      setError('');
                      setNotice('');
                      setShowAddMember(true);
                    }}
                  >
                    <UserPlus className="h-4 w-4" />
                    Add Member
                  </Button>
                </>
              )}

              <Users className="h-5 w-5 text-gray-400" />
            </div>
          }
        />

        <CardBody className="p-0">
          {loading ? (
            <TableSkeleton rows={6} columns={6} />
          ) : profiles.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No users found"
              description="Try a different search or filter."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px] text-left text-sm">
                <thead className="sticky top-0 z-10 border-y border-line bg-surface-workspace text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                  <tr>
                    {!hideCheckboxColumn && (
                      <th className="px-2 py-3">
                        <input
                          type="checkbox"
                          checked={selectedMemberIds.size > 0 && selectedMemberIds.size === selectableCount}
                          onChange={() => {
                            if (selectedMemberIds.size === selectableCount) {
                              clearSelection();
                            } else {
                              setSelectedMemberIds(
                                new Set(
                                  profiles
                                    .filter(
                                      (p) =>
                                        p.role !== 'admin' &&
                                        p.id !== currentUser?.id,
                                    )
                                    .map((p) => p.id),
                                ),
                              );
                            }
                          }}
                          aria-label="Select all"
                        />
                      </th>
                    )}
                    <th className="px-5 py-3">User</th>
                    <th className="px-5 py-3">Role</th>
                    <th className="px-5 py-3">Department</th>
                    <th className="px-5 py-3">
                      Account Status
                    </th>
                    <th className="px-5 py-3">
                      Library Membership
                    </th>
                    <th className="px-5 py-3 text-right">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-line bg-surface-elevated">
                  {profiles.map((p) => {
                    const changingStatus =
                      changingStatusProfileId === p.id;

                    const isAdministrator =
                      p.role === 'admin';

                    return (
                      <tr
                        key={p.id}
                        className="transition-surface hover:bg-surface-card"
                      >
                        {!hideCheckboxColumn && (
                          <td className="px-2 py-4">
                            {p.role !== 'admin' && p.id !== currentUser?.id ? (
                              <input
                                type="checkbox"
                                checked={selectedMemberIds.has(p.id)}
                                onChange={() => {
                                  setSelectedMemberIds((current) => {
                                    const next = new Set(current);
                                    if (next.has(p.id)) {
                                      next.delete(p.id);
                                    } else {
                                      next.add(p.id);
                                    }
                                    return next;
                                  });
                                }}
                                aria-label={`Select ${p.full_name || p.email}`}
                              />
                            ) : (
                              <span className="text-gray-400 text-xs">—</span>
                            )}
                          </td>
                        )}
                        <td className="px-5 py-4">
                          <p className="font-medium text-primary-900">
                            {p.full_name || 'Unnamed User'}
                          </p>

                          <p className="mt-0.5 text-xs text-ink-muted">
                            {p.email}
                          </p>

                          {p.roll_no && (
                            <p className="mt-0.5 text-xs text-ink-muted">
                              Roll No. {p.roll_no}
                            </p>
                          )}
                        </td>

                        <td className="px-5 py-4">
                          <Badge
                            tone={
                              p.role === 'admin'
                                ? 'error'
                                : p.role === 'librarian'
                                  ? 'accent'
                                  : 'primary'
                            }
                          >
                            {getRoleLabel(p.role)}
                          </Badge>
                        </td>

                        <td className="px-5 py-4 text-ink-muted">
                          {p.department ?? '—'}
                        </td>

                        <td className="px-5 py-4">
                          <Badge
                            tone={
                              p.is_active
                                ? 'success'
                                : 'error'
                            }
                          >
                            {p.is_active
                              ? 'Active'
                              : 'Inactive'}
                          </Badge>
                        </td>

                        <td className="px-5 py-4">
                          {p.member ? (
                            <div className="flex items-center gap-2">
                              <Badge
                                tone={
                                  p.member.is_active
                                    ? 'success'
                                    : 'error'
                                }
                              >
                                {p.member.is_active
                                  ? 'Active'
                                  : 'Inactive'}
                              </Badge>

                              <span className="tabular-data font-mono text-xs text-ink-secondary">
                                {p.member.member_code}
                              </span>
                            </div>
                          ) : (
                            <span className="text-ink-muted">
                              Not a member
                            </span>
                          )}
                        </td>

                        <td className="px-5 py-4">
                          <div className="flex justify-end gap-1">
                            <IconButton
                              label="View details"
                              onClick={() =>
                                setSelectedProfile(p)
                              }
                            >
                              <Eye className="h-4 w-4" />
                            </IconButton>

                            {canManageMembership && (
                              <>
                                {canEditProfiles && (
                                  <IconButton
                                    label="Edit profile"
                                    onClick={() =>
                                      setEditingProfile(p)
                                    }
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </IconButton>
                                )}

                                <IconButton
                                  label="Manage membership"
                                  onClick={() =>
                                    setManagingMember(p)
                                  }
                                >
                                  <BookOpen className="h-4 w-4" />
                                </IconButton>
                              </>
                            )}

                            {canManageAccountStatus &&
                              !isAdministrator && (
                                <IconButton
                                  label="Change password"
                                  onClick={() =>
                                    setChangingPasswordProfile(p)
                                  }
                                >
                                  <KeyRound className="h-4 w-4" />
                                </IconButton>
                              )}

                              {canManageAccountStatus &&
                                !isAdministrator && (
                                <IconButton
                                  label={
                                    p.is_active
                                      ? 'Deactivate account'
                                      : 'Reactivate account'
                                  }
                                  disabled={changingStatus}
                                  onClick={() =>
                                    void handleMemberStatusChange(
                                      p,
                                    )
                                  }
                                >
                                  {changingStatus ? (
                                    <RefreshCw className="h-4 w-4 animate-spin" />
                                  ) : p.is_active ? (
                                    <UserX className="h-4 w-4" />
                                  ) : (
                                    <UserCheck className="h-4 w-4" />
                                  )}
                                </IconButton>
                              )}

                            {canManageAccountStatus &&
                              !isAdministrator && (
                                <IconButton
                                  label="Delete member"
                                  disabled={deletingMemberProfileId === p.id}
                                  onClick={() => void handleDeleteMember(p)}
                                >
                                  {deletingMemberProfileId === p.id ? (
                                    <RefreshCw className="h-4 w-4 animate-spin" />
                                  ) : (
                                    <Trash2 className="h-4 w-4" />
                                  )}
                                </IconButton>
                              )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {showAddMember && (
        <AddMemberEditor
          onClose={() => setShowAddMember(false)}
          onSave={async (input) => {
            await provisionMember(input);

            setShowAddMember(false);
            showSuccess(
              'Member account created. Initial password is DOB formatted as DDMMYYYY.',
            );

            await loadData();
          }}
        />
      )}

      {pendingInvitation && (
        <InvitationLinkDialog
          fullName={pendingInvitation.fullName}
          email={pendingInvitation.email}
          invitationLink={pendingInvitation.invitationLink}
          verificationType={pendingInvitation.verificationType ?? 'invite'}
          purpose={pendingInvitation.purpose ?? 'created'}
          onClose={() => setPendingInvitation(null)}
        />
      )}

      {showBulkImport && (
        <BulkImportStudentsEditor
          onClose={() => setShowBulkImport(false)}
          onImported={async () => {
            await loadData();
          }}
        />
      )}

      {showBulkDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowBulkDeleteConfirm(false)} />
          <div className="relative bg-white rounded-lg shadow-lg p-6 w-full max-w-md mx-4">
            <h3 className="text-lg font-semibold text-primary-900 mb-2">
              Delete {selectedMemberIds.size} member{selectedMemberIds.size === 1 ? '' : 's'}?
            </h3>
            <p className="text-sm text-gray-600 mb-4">
              This permanently removes the selected accounts, library memberships,
              loan history, reservations, fines, notifications, and audit records.
              This action cannot be undone.
            </p>

            <div className="mb-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bulkForceDelete}
                  onChange={(e) => setBulkForceDelete(e.target.checked)}
                  className="rounded text-primary-600 focus:ring-primary-500"
                />
                <span className="text-sm text-gray-700">
                  Force delete (also remove loans, fines, and reservations)
                </span>
              </label>
              <p className="mt-1 text-xs text-gray-500">
                Use only if members have active or overdue loans that block deletion.
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setShowBulkDeleteConfirm(false)}
                disabled={bulkProcessing}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={handleConfirmBulkDelete}
                disabled={bulkProcessing}
              >
                {bulkProcessing ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  'Delete Selected'
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {changingPasswordProfile && (
        <ChangePasswordModal
          profile={changingPasswordProfile}
          onClose={() => setChangingPasswordProfile(null)}
          onSuccess={(message) => {
            setChangingPasswordProfile(null);
            showSuccess(message);
          }}
        />
      )}

      {editingProfile && (
        <ProfileEditor
          profile={editingProfile}
          onClose={() => setEditingProfile(null)}
          onSave={async (input) => {
            await updateProfileRecord(
              editingProfile.id,
              input,
            );

            setEditingProfile(null);

            showSuccess(
              'Profile updated successfully.',
            );

            await loadData();
          }}
        />
      )}

      {managingMember && (
        <MemberEditor
          profile={managingMember}
          onClose={() => setManagingMember(null)}
          onSave={async (input) => {
            if (managingMember.member) {
              await updateMemberRecord(
                managingMember.member.id,
                input,
              );
            } else {
              await createMemberRecord(
                managingMember.id,
                input,
              );
            }

            setManagingMember(null);

            showSuccess(
              'Membership updated successfully.',
            );

            await loadData();
          }}
        />
      )}

      {selectedProfile && (
        <ProfileDetails
          profile={selectedProfile}
          canManageMembership={canManageMembership}
          canEditProfiles={canEditProfiles}
          canManageAccountStatus={canManageAccountStatus}
          changingStatus={
            changingStatusProfileId ===
            selectedProfile.id
          }
          onClose={() => setSelectedProfile(null)}
          onEditProfile={() => {
            setSelectedProfile(null);
            setEditingProfile(selectedProfile);
          }}
          onManageMember={() => {
            setSelectedProfile(null);
            setManagingMember(selectedProfile);
          }}
          onChangeStatus={() =>
            void handleMemberStatusChange(
              selectedProfile,
            )
          }
        />
      )}
    </div>
  );
}

function ChangePasswordModal({
  profile,
  onClose,
  onSuccess,
}: {
  profile: ProfileWithMember;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setWarning('');

    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }

    setSaving(true);
    try {
      const { data, error: fnError } = await supabase.functions.invoke(
        'admin-change-password',
        {
          body: {
            userId: profile.id,
            newPassword,
          },
        },
      );

      if (fnError) {
        throw new Error(fnError.message || 'Failed to change password.');
      }

      const payload = (data ?? {}) as {
        partialState?: boolean;
        rollbackWarning?: string;
        message?: string;
      };

      setNewPassword('');

      if (payload.partialState && payload.rollbackWarning) {
        setWarning(payload.rollbackWarning);
        return;
      }

      onSuccess(
        payload.message ||
          `Password updated for ${profile.full_name || profile.email}.`,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to change password.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Change Password"
      onClose={saving ? () => undefined : onClose}
      maxWidth="max-w-md"
    >
      <form
        onSubmit={(event) => void handleSubmit(event)}
        className="space-y-4 p-5"
      >
        <p className="text-sm text-gray-600">
          Set a new password for{' '}
          <span className="font-medium text-primary-900">
            {profile.full_name || profile.email}
          </span>
          . This action is recorded in audit logs.
        </p>

        {error && (
          <Feedback
            tone="error"
            message={error}
            onDismiss={() => setError('')}
          />
        )}

        {warning && (
          <div className="rounded-lg border border-warning-200 bg-warning-50 p-3 text-xs text-warning-800">
            {warning}
          </div>
        )}

        <Field label="New Password *">
          <input
            type="password"
            className="input"
            minLength={8}
            required
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Minimum 8 characters"
          />
        </Field>

        <div className="flex justify-end gap-3 pt-2">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Update Password
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function Feedback({
  tone,
  message,
  onDismiss,
}: {
  tone: 'success' | 'error';
  message: string;
  onDismiss: () => void;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
        tone === 'success'
          ? 'border-success-200 bg-success-50 text-success-700'
          : 'border-error-200 bg-error-50 text-error-700'
      }`}
      role="status"
    >
      <span>{message}</span>

      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss message"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  children,
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={onClick}
      aria-label={label}
      disabled={disabled}
    >
      {children}
    </Button>
  );
}

function Modal({
  title,
  children,
  onClose,
  maxWidth = 'max-w-xl',
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  maxWidth?: string;
}) {
  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-primary-950/40 p-4 sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`mx-auto w-full ${maxWidth} rounded-xl bg-white shadow-xl`}
      >
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <h3 className="font-serif text-xl font-semibold text-primary-900">
            {title}
          </h3>

          <button
            type="button"
            className="rounded p-1 text-gray-500 hover:bg-gray-100"
            onClick={onClose}
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {children}
      </div>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block text-sm font-medium text-gray-700">
      <span className="mb-1.5 block">{label}</span>
      {children}
    </label>
  );
}

function Detail({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div>
      <p className="text-xs font-medium uppercase text-gray-400">
        {label}
      </p>

      <p className="mt-1 text-gray-700">{value}</p>
    </div>
  );
}

function InvitationLinkDialog({
  fullName,
  email,
  invitationLink,
  verificationType,
  purpose,
  onClose,
}: PendingInvitation & {
  verificationType: 'invite' | 'recovery';
  purpose: 'created' | 'reissued';
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');
  const [showLink, setShowLink] = useState(false);
  const isRecovery = verificationType === 'recovery';
  const isReissued = purpose === 'reissued';

  async function handleCopy() {
    setCopyError('');
    try {
      await copyInvitationLink(invitationLink);
      setCopied(true);
    } catch (cause) {
      setCopied(false);
      setShowLink(true);
      setCopyError(
        cause instanceof Error
          ? cause.message
          : 'Unable to copy the account setup link.',
      );
    }
  }

  const modalTitle = isRecovery
    ? 'Account setup recovery link ready'
    : isReissued
      ? 'Fresh invitation link ready'
      : 'Private invitation link ready';

  const actionLabel = isRecovery ? 'recovery link' : 'invitation link';

  return (
    <Modal title={modalTitle} onClose={onClose}>
      <div className="space-y-4 p-5">
        <div className="rounded-lg border border-success-100 bg-success-50 p-4 text-sm text-success-800">
          <p className="font-medium">
            {isReissued
              ? 'A fresh account setup link was generated for the existing account.'
              : 'Account, profile, and membership created.'}
          </p>
          <p className="mt-1 text-xs">
            No email was sent. Copy this one-time {actionLabel} and share it privately with {fullName} ({email}).
          </p>
          {isReissued && (
            <p className="mt-2 text-xs font-medium">
              Share the newest link only. Do not reuse an older link.
            </p>
          )}
        </div>

        <Button type="button" onClick={() => void handleCopy()} className="w-full">
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? 'Link copied' : `Copy ${actionLabel}`}
        </Button>

        {copyError && (
          <p className="text-xs text-error-700" role="alert">{copyError}</p>
        )}

        <button
          type="button"
          className="w-full text-center text-sm font-medium text-primary-700 hover:text-primary-900"
          onClick={() => setShowLink((value) => !value)}
        >
          {showLink ? 'Hide link' : 'Show link'}
        </button>

        {showLink && (
          <div>
            <label htmlFor="manual-invitation-link" className="label">
              Select and copy the private account setup link
            </label>
            <input
              id="manual-invitation-link"
              className="input text-xs"
              readOnly
              value={invitationLink}
              onFocus={(event) => event.currentTarget.select()}
            />
          </div>
        )}

        <div className="rounded-lg border border-warning-100 bg-warning-50 p-3 text-xs text-warning-800">
          <p className="font-medium">Keep this link private.</p>
          <p className="mt-1">
            Anyone who has the link may be able to use it to access the account setup flow. Share it only with the intended member, never in a group or public channel. The link is single-use and follows the expiry configured in Supabase Auth.
          </p>
        </div>

        <div className="flex justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function AddMemberEditor({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (input: ProvisionMemberInput) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [role, setRole] =
    useState<ProvisionMemberInput['role']>('student');

  const [fields, setFields] = useState({
    fullName: '',
    email: '',
    department: '',
    dateOfBirth: '',
    registerNumber: '',
    year: '1',
    section: '',
    employeeId: '',
    rollNo: '',
  });

  const isStudent = role === 'student';

  const setField = (
    name: keyof typeof fields,
    value: string,
  ) => {
    setFields((current) => ({
      ...current,
      [name]: value,
    }));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();

    setSaving(true);
    setFormError('');

    try {
      const fullName = fields.fullName.trim();
      const email = fields.email.trim().toLowerCase();
      const department = fields.department.trim();
      const dateOfBirth = fields.dateOfBirth.trim();

      if (!fullName) {
        throw new Error('Full name is required.');
      }

      if (!email) {
        throw new Error('Email is required.');
      }

      if (!department) {
        throw new Error('Department is required.');
      }

      if (!dateOfBirth) {
        throw new Error('Date of Birth is required.');
      }

      const dobPassword = parseDobToDdmmyyyy(dateOfBirth);
      if (!dobPassword) {
        throw new Error(
          'Invalid Date of Birth format (use DD-MM-YYYY or YYYY-MM-DD).',
        );
      }

      const input: ProvisionMemberInput = {
        fullName,
        email,
        role,
        department,
        dateOfBirth,
      };

        if (isStudent) {
          const registerNumber =
            fields.registerNumber.trim();
          const rollNo = fields.rollNo.trim().toUpperCase();
          const section = fields.section.trim();
        const year = Number(fields.year);

        if (!registerNumber) {
          throw new Error(
            'Register number is required.',
          );
        }

        if (
          !/^9536[0-9]{2}244[0-9]{3}@ritrjpm\.ac\.in$/.test(
            email,
          )
        ) {
          throw new Error(
            'Student email must match 9536YY244XXX@ritrjpm.ac.in.',
          );
        }

        if (
          !Number.isInteger(year) ||
          year < 1 ||
          year > 4
        ) {
          throw new Error(
            'Year must be between 1 and 4.',
          );
        }

        if (!section) {
          throw new Error('Section is required.');
        }

        input.registerNumber = registerNumber;
        input.year = year;
        input.section = section;
        if (rollNo) {
          input.rollNo = rollNo;
        }
      } else {
        const employeeId =
          fields.employeeId.trim();

        if (!employeeId) {
          throw new Error(
            'Employee ID is required.',
          );
        }

        input.employeeId = employeeId;
      }

      await onSave(input);
    } catch (cause) {
      setFormError(
        cause instanceof Error
          ? cause.message
          : 'Unable to create the member.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Add Member"
      onClose={saving ? () => undefined : onClose}
    >
      <form
        onSubmit={(event) => void submit(event)}
        className="space-y-4 p-5"
      >
        {formError && (
          <Feedback
            tone="error"
            message={formError}
            onDismiss={() => setFormError('')}
          />
        )}

        <div className="rounded-lg border border-primary-100 bg-primary-50 p-3 text-sm text-primary-800">
          <p className="font-medium">
            Administrator-controlled account creation
          </p>

          <p className="mt-1 text-xs text-primary-700">
            The system automatically creates the login
            account, profile, and library membership.
            Initial password defaults to DOB formatted as DDMMYYYY when valid.
          </p>
        </div>

        <Field label="Role *">
          <select
            className="input"
            required
            value={role}
            onChange={(e) =>
              setRole(
                e.target.value as ProvisionMemberInput['role'],
              )
            }
          >
            <option value="student">Student</option>
            <option value="faculty">Faculty</option>
            <option value="staff">Staff</option>
            <option value="hod">HOD</option>
            <option value="librarian">Librarian</option>
          </select>
        </Field>

        <Field label="Full Name *">
          <input
            className="input"
            required
            value={fields.fullName}
            onChange={(e) =>
              setField('fullName', e.target.value)
            }
            placeholder="Enter full name"
          />
        </Field>

        <Field label="Email *">
          <input
            className="input"
            type="email"
            required
            value={fields.email}
            onChange={(e) =>
              setField('email', e.target.value)
            }
            placeholder={
              isStudent
                ? '9536YY244XXX@ritrjpm.ac.in'
                : 'Enter email address'
            }
          />

          {isStudent && (
            <p className="mt-1 text-xs text-gray-500">
              Required format:
              9536YY244XXX@ritrjpm.ac.in
            </p>
          )}
        </Field>

        <Field label="Department *">
          <input
            className="input"
            required
            value={fields.department}
            onChange={(e) =>
              setField('department', e.target.value)
            }
            placeholder="Enter department"
          />
        </Field>

        <Field label="Date of Birth *">
          <input
            className="input"
            type="date"
            required
            value={fields.dateOfBirth}
            onChange={(e) =>
              setField('dateOfBirth', e.target.value)
            }
          />
          <p className="mt-1 text-xs text-gray-500">
            Used to derive the initial DDMMYYYY password for first-time sign-in.
          </p>
        </Field>

        {isStudent ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Register Number *">
              <input
                className="input"
                required
                value={fields.registerNumber}
                onChange={(e) =>
                  setField(
                    'registerNumber',
                    e.target.value,
                  )
                }
                placeholder="Enter register number"
              />
            </Field>

            <Field label="Roll Number">
              <input
                className="input"
                value={fields.rollNo}
                onChange={(e) =>
                  setField('rollNo', e.target.value.toUpperCase())
                }
                placeholder="e.g., 24CB043"
              />
              <p className="mt-1 text-xs text-gray-500">
                Optional college ID card barcode. Stored uppercase.
              </p>
            </Field>

            <Field label="Year *">
              <select
                className="input"
                required
                value={fields.year}
                onChange={(e) =>
                  setField('year', e.target.value)
                }
              >
                <option value="1">1st Year</option>
                <option value="2">2nd Year</option>
                <option value="3">3rd Year</option>
                <option value="4">4th Year</option>
              </select>
            </Field>

            <Field label="Section *">
              <input
                className="input"
                required
                value={fields.section}
                onChange={(e) =>
                  setField('section', e.target.value)
                }
                placeholder="Example: A"
              />
            </Field>
          </div>
        ) : (
          <Field label="Employee ID *">
            <input
              className="input"
              required
              value={fields.employeeId}
              onChange={(e) =>
                setField(
                  'employeeId',
                  e.target.value,
                )
              }
              placeholder="Enter employee ID"
            />
          </Field>
        )}

        <div className="rounded-lg border border-gray-100 bg-gray-50 p-3 text-xs text-gray-600">
          <p>
            <strong>Library membership:</strong>{' '}
            automatically configured by role.
          </p>

          <p className="mt-1">
            Students receive a maximum of 2 books.
            Faculty, Staff, HOD, and Librarian receive
            a maximum of 3 books.
          </p>

          <p className="mt-1">
            The account starts active immediately.
          </p>
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </Button>

          <Button
            type="submit"
            loading={saving}
          >
            Create Member
          </Button>
        </div>
      </form>
    </Modal>
  );
}

type BulkRowOutcome =
  | 'created'
  | 'failed_rolled_back'
  | 'failed_cleanup_warning'
  | 'rejected_not_created'
  | 'uncertain'
  | 'not_submitted';

interface BulkTrackedRowResult {
  rowNumber: number;
  fullName: string;
  email: string;
  registerNumber: string;
  rollNo: string;
  outcome: BulkRowOutcome;
  invitationLink?: string;
  cleanupWarning?: string;
  message: string;
}

interface BulkBatchProgress {
  currentBatch: number;
  totalBatches: number;
  retrying?: boolean;
}

function BulkImportStudentsEditor({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: () => Promise<void>;
}) {
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<BulkStudentRow[]>([]);
  const [formError, setFormError] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [validating, setValidating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importCompleted, setImportCompleted] = useState(false);
  const [batchProgress, setBatchProgress] =
    useState<BulkBatchProgress | null>(null);
  const [importStoppedReason, setImportStoppedReason] = useState('');
  const [trackedResults, setTrackedResults] = useState<
    BulkTrackedRowResult[]
  >([]);

  const validRows = rows.filter(
    (row) => row.errors.length === 0,
  );

  const invalidRows = rows.filter(
    (row) => row.errors.length > 0,
  );

  const createdCount = trackedResults.filter(
    (row) => row.outcome === 'created',
  ).length;
  const failedCount = trackedResults.filter(
    (row) => row.outcome === 'failed_rolled_back',
  ).length;
  const rejectedCount = trackedResults.filter(
    (row) => row.outcome === 'rejected_not_created',
  ).length;
  const cleanupWarningCount = trackedResults.filter(
    (row) => row.outcome === 'failed_cleanup_warning',
  ).length;
  const uncertainCount = trackedResults.filter(
    (row) => row.outcome === 'uncertain',
  ).length;
  const manualReviewCount = cleanupWarningCount + uncertainCount;
  const notSubmittedCount = trackedResults.filter(
    (row) => row.outcome === 'not_submitted',
  ).length;
  const retryableRows = validRows.filter((row) =>
    trackedResults.some(
      (result) =>
        result.rowNumber === row.rowNumber &&
        result.outcome === 'not_submitted',
    ),
  );
  const processedCount = trackedResults.length - notSubmittedCount;

  const handleFile = async (file: File) => {
    setFormError('');
    setImportCompleted(false);
    setBatchProgress(null);
    setImportStoppedReason('');
    setTrackedResults([]);
    setRows([]);
    setFileName('');

    if (!file) {
      return;
    }

    const extension = file.name
      .split('.')
      .pop()
      ?.toLowerCase();

    if (extension !== 'csv') {
      setFormError(
        'Please upload a CSV file. Excel import can be added separately.',
      );
      return;
    }

    setValidating(true);
    setFileName(file.name);

    try {
      const text = await file.text();
      const parsedRows = parseStudentCsv(text);

      setRows(parsedRows);

      if (parsedRows.length === 0) {
        setFormError(
          'The CSV file does not contain any student rows.',
        );
      }
    } catch (cause) {
      setFormError(
        cause instanceof Error
          ? cause.message
          : 'Unable to read the CSV file.',
      );
    } finally {
      setValidating(false);
    }
  };

  const handleInputChange = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];

    if (file) {
      void handleFile(file);
    }

    event.target.value = '';
  };

  const preflightExistingRecords = async (
    candidateRows: BulkStudentRow[],
  ): Promise<boolean> => {
    if (candidateRows.length === 0) {
      return false;
    }

    setValidating(true);
    setFormError('');

    try {
      const existingProfiles = await getMembers();
      const existingEmails = new Set(
        existingProfiles
          .map((profile) => profile.email.trim().toLowerCase())
          .filter(Boolean),
      );
      const existingRegisterNumbers = new Set(
        existingProfiles
          .map((profile) => profile.register_number?.trim() ?? '')
          .filter(Boolean),
      );
      const existingRollNos = new Set(
        existingProfiles
          .map((profile) => profile.roll_no?.trim().toUpperCase() ?? '')
          .filter(Boolean),
      );
      const existingMemberCodes = new Set(
        existingProfiles
          .map((profile) => profile.member?.member_code?.trim() ?? '')
          .filter(Boolean),
      );
      const candidateRowNumbers = new Set(
        candidateRows.map((row) => row.rowNumber),
      );
      let duplicateCount = 0;

      const checkedRows = rows.map((row) => {
        if (
          !candidateRowNumbers.has(row.rowNumber) ||
          row.errors.length > 0
        ) {
          return row;
        }

        const additionalErrors: string[] = [];
        const normalizedEmail = row.email.trim().toLowerCase();
        const normalizedRegisterNumber = row.registerNumber.trim();
        const normalizedRollNo = (row.rollNo ?? '').trim().toUpperCase();

        if (existingEmails.has(normalizedEmail)) {
          additionalErrors.push(
            'This college email already exists in the Members directory.',
          );
        }
        if (existingRegisterNumbers.has(normalizedRegisterNumber)) {
          additionalErrors.push(
            'This register number already exists in the Members directory.',
          );
        }
        if (normalizedRollNo && existingRollNos.has(normalizedRollNo)) {
          additionalErrors.push(
            'This roll number already exists in the Members directory.',
          );
        }
        if (existingMemberCodes.has(normalizedRegisterNumber)) {
          additionalErrors.push(
            'This library member code is already in use.',
          );
        }

        if (additionalErrors.length > 0) {
          duplicateCount += 1;
          return {
            ...row,
            errors: [...row.errors, ...additionalErrors],
          };
        }

        return row;
      });

      if (duplicateCount > 0) {
        setRows(checkedRows);
        setFormError(
          `The full-file duplicate check found ${duplicateCount} row(s) that already exist. No new accounts were submitted. Correct the CSV and upload it again.`,
        );
        return false;
      }

      return true;
    } catch (cause) {
      setFormError(
        cause instanceof Error
          ? `Unable to complete the full-file duplicate check. No accounts were submitted. ${cause.message}`
          : 'Unable to complete the full-file duplicate check. No accounts were submitted.',
      );
      return false;
    } finally {
      setValidating(false);
    }
  };

  const runBatchImports = async (
    sourceRows: BulkStudentRow[],
    retrying: boolean,
  ) => {
    if (sourceRows.length === 0 || importing || validating) {
      return;
    }

    setFormError('');
    setImportStoppedReason('');
    setImporting(true);
    setImportCompleted(false);

    const batches: BulkStudentRow[][] = [];
    for (let index = 0; index < sourceRows.length; index += CLIENT_BATCH_SIZE) {
      batches.push(sourceRows.slice(index, index + CLIENT_BATCH_SIZE));
    }

    const previousResultsByRow = new Map<number, BulkTrackedRowResult>(
      (retrying ? trackedResults : []).map((result) => [
        result.rowNumber,
        result,
      ] as const),
    );
    const workingResults: BulkTrackedRowResult[] = validRows.map((row) =>
      previousResultsByRow.get(row.rowNumber) ?? {
        rowNumber: row.rowNumber,
        fullName: row.fullName,
        email: row.email,
        registerNumber: row.registerNumber,
        rollNo: row.rollNo,
        outcome: 'not_submitted',
        message: 'Not yet submitted.',
      },
    );
    const resultIndexByRow = new Map<number, number>(
      workingResults.map((result, index) => [result.rowNumber, index] as const),
    );

    setTrackedResults(workingResults);
    setBatchProgress({
      currentBatch: 1,
      totalBatches: batches.length,
      retrying,
    });

    let anyBatchAttempted = false;

    try {
      for (let batchIndex = 0; batchIndex < batches.length; batchIndex += 1) {
        const batchRows = batches[batchIndex];

        setBatchProgress({
          currentBatch: batchIndex + 1,
          totalBatches: batches.length,
          retrying,
        });

        const payloadRows = batchRows.map((row) => ({
          fullName: row.fullName,
          email: row.email,
          registerNumber: row.registerNumber,
          department: row.department,
          year: row.year as number,
          section: row.section,
          dateOfBirth: row.dateOfBirth,
          rollNo: row.rollNo,
        }));

        try {
          anyBatchAttempted = true;
          const batchResult = await bulkImportStudents(payloadRows);

          batchRows.forEach((sourceRow) => {
            const resultIndex = resultIndexByRow.get(sourceRow.rowNumber);
            const serverRow = batchResult.results.find(
              (result) =>
                result.email.trim().toLowerCase() === sourceRow.email.trim().toLowerCase() &&
                result.registerNumber.trim() === sourceRow.registerNumber.trim(),
            );

            if (
              resultIndex === undefined ||
              !serverRow ||
              serverRow.email.trim().toLowerCase() !== sourceRow.email.trim().toLowerCase() ||
              serverRow.registerNumber.trim() !== sourceRow.registerNumber.trim()
            ) {
              throw new BulkImportBatchError(
                'The response could not be safely matched to the submitted student. The outcome of this batch requires manual review.',
                { isUncertain: true },
              );
            }

            if (serverRow.success) {
              if (!serverRow.invitationLink) {
                throw new BulkImportBatchError(
                  'A successful student result did not include a verified invitation link. The outcome of this batch requires manual review.',
                  { isUncertain: true },
                );
              }
              workingResults[resultIndex] = {
                rowNumber: sourceRow.rowNumber,
                fullName: sourceRow.fullName,
                email: sourceRow.email,
                registerNumber: sourceRow.registerNumber,
                rollNo: sourceRow.rollNo,
                outcome: 'created',
                invitationLink: serverRow.invitationLink,
                message:
                  'Account, profile, and library membership created. Initial password is set from the student\'s date of birth (DDMMYYYY).',
              };
            } else if (serverRow.cleanupStatus === 'cleanup_warning') {
              workingResults[resultIndex] = {
                rowNumber: sourceRow.rowNumber,
                fullName: sourceRow.fullName,
                email: sourceRow.email,
                registerNumber: sourceRow.registerNumber,
                rollNo: sourceRow.rollNo,
                outcome: 'failed_cleanup_warning',
                cleanupWarning: serverRow.cleanupWarning,
                message:
                  serverRow.error ??
                  serverRow.cleanupWarning ??
                  'Unable to create student; manual cleanup check required.',
              };
            } else if (serverRow.cleanupStatus === 'rolled_back') {
              workingResults[resultIndex] = {
                rowNumber: sourceRow.rowNumber,
                fullName: sourceRow.fullName,
                email: sourceRow.email,
                registerNumber: sourceRow.registerNumber,
                rollNo: sourceRow.rollNo,
                outcome: 'failed_rolled_back',
                message:
                  serverRow.error ??
                  'Unable to create student. The server confirmed that rollback completed.',
              };
            } else {
              throw new BulkImportBatchError(
                'A failed student result did not include a verified rollback status. The outcome of this batch requires manual review.',
                { isUncertain: true },
              );
            }
          });

          setTrackedResults([...workingResults]);
        } catch (cause) {
          const isBatchError = cause instanceof BulkImportBatchError;
          const isUncertain = isBatchError ? cause.isUncertain : true;
          const wasSubmitted = isBatchError ? cause.wasSubmitted : true;
          const failureMessage =
            cause instanceof Error
              ? cause.message
              : 'Unable to complete this batch.';
          const failureOutcome: BulkRowOutcome = !wasSubmitted
            ? 'not_submitted'
            : isUncertain
              ? 'uncertain'
              : 'rejected_not_created';

          batchRows.forEach((sourceRow) => {
            const resultIndex = resultIndexByRow.get(sourceRow.rowNumber);
            if (resultIndex === undefined) return;

              workingResults[resultIndex] = {
                rowNumber: sourceRow.rowNumber,
                fullName: sourceRow.fullName,
                email: sourceRow.email,
                registerNumber: sourceRow.registerNumber,
                rollNo: sourceRow.rollNo,
                outcome: failureOutcome,
              message: !wasSubmitted
                ? `Not submitted: ${failureMessage}`
                : isUncertain
                  ? `Outcome unknown due to timeout or network failure (${failureMessage}). Rows in this batch may already exist in Supabase. Do not blindly retry.`
                  : `Rejected before account creation: ${failureMessage}`,
            };
          });

          setTrackedResults([...workingResults]);
          setImportStoppedReason(
            !wasSubmitted
              ? `Stopped before submitting Batch ${batchIndex + 1} of ${batches.length}. The batch remains eligible for retry after the issue is resolved.`
              : isUncertain
                ? `Stopped at Batch ${batchIndex + 1} of ${batches.length} because its outcome is unknown. Earlier invitation links were preserved. Do not retry this uncertain batch.`
                : `Stopped at Batch ${batchIndex + 1} of ${batches.length}. The server rejected this batch before provisioning; later rows were not submitted.`,
          );
          break;
        }
      }
    } finally {
      setImporting(false);
      setImportCompleted(true);
      if (anyBatchAttempted) {
        try {
          await onImported();
        } catch (refreshError) {
          setFormError(
            refreshError instanceof Error
              ? refreshError.message
              : 'Import finished, but the Members list could not be refreshed automatically.',
          );
        }
      }
    }
  };

  const handleImport = async () => {
    if (
      validating ||
      importing ||
      importCompleted ||
      rows.length === 0 ||
      invalidRows.length > 0
    ) {
      return;
    }

    const preflightPassed = await preflightExistingRecords(validRows);
    if (!preflightPassed) return;

    await runBatchImports(validRows, false);
  };

  const handleRetryRemaining = async () => {
    if (validating || importing || retryableRows.length === 0) {
      return;
    }

    const preflightPassed = await preflightExistingRecords(retryableRows);
    if (!preflightPassed) return;

    await runBatchImports(retryableRows, true);
  };

  const isBusy = validating || importing;
  const completed = importCompleted;
  const showResultsView = importing || importCompleted;

  return (
    <Modal
      title="Bulk Import Students"
      onClose={isBusy ? () => undefined : onClose}
      maxWidth="max-w-6xl"
    >
      <div className="space-y-5 p-5">
        {formError && (
          <Feedback
            tone="error"
            message={formError}
            onDismiss={() => setFormError('')}
          />
        )}

        {showResultsView && batchProgress && (
          <div className="space-y-3">
            <div
              className={`rounded-lg border p-4 ${
                importing
                  ? 'border-primary-100 bg-primary-50 text-primary-800'
                  : manualReviewCount > 0 ||
                    failedCount > 0 ||
                    rejectedCount > 0 ||
                    notSubmittedCount > 0
                    ? 'border-error-100 bg-error-50 text-error-700'
                    : 'border-success-100 bg-success-50 text-success-700'
              }`}
            >
              <div className="flex items-start gap-3">
                {importing ? (
                  <Clock className="mt-0.5 h-5 w-5 shrink-0" />
                ) : manualReviewCount === 0 &&
                  failedCount === 0 &&
                  rejectedCount === 0 &&
                  notSubmittedCount === 0 ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                ) : (
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                )}

                <div>
                  <p className="font-medium">
                    {importing
                      ? `${batchProgress.retrying ? 'Retrying' : 'Importing'} Batch ${batchProgress.currentBatch} of ${batchProgress.totalBatches}…`
                      : manualReviewCount === 0 &&
                          failedCount === 0 &&
                          rejectedCount === 0 &&
                          notSubmittedCount === 0
                        ? 'Student import completed successfully.'
                        : 'Student import completed with issues requiring attention.'}
                  </p>

                  <p className="mt-1 text-xs">
                    {importing
                      ? `Processed ${processedCount} of ${trackedResults.length} students so far. Do not close this window until processing stops.`
                      : `Batch ${batchProgress.currentBatch} of ${batchProgress.totalBatches}: ${createdCount} created, ${failedCount} rolled back, ${rejectedCount} rejected before creation, ${manualReviewCount} requiring manual review, ${notSubmittedCount} not yet submitted.`}
                  </p>

                  {importStoppedReason && (
                    <p className="mt-2 text-xs font-medium">
                      {importStoppedReason}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <BulkSummaryCard
                label="Processed"
                value={processedCount}
                tone="neutral"
              />
              <BulkSummaryCard
                label="Created"
                value={createdCount}
                tone="success"
              />
              <BulkSummaryCard
                label="Failed (Rolled Back)"
                value={failedCount}
                tone="error"
              />
              <BulkSummaryCard
                label="Rejected — Not Created"
                value={rejectedCount}
                tone="error"
              />
              <BulkSummaryCard
                label="Manual Review"
                value={manualReviewCount}
                tone="warning"
              />
              <BulkSummaryCard
                label="Not Submitted"
                value={notSubmittedCount}
                tone="neutral"
              />
            </div>
          </div>
        )}

        {!showResultsView && (
          <>
            <div className="rounded-lg border border-primary-100 bg-primary-50 p-4">
              <div className="flex items-start gap-3">
                <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-primary-700" />

                <div className="text-sm text-primary-800">
                  <p className="font-medium">
                    Import multiple students at once
                  </p>

                  <p className="mt-1 text-xs text-primary-700">
                    Upload a CSV containing the student details.
                    The system will validate every row before
                    any account is created. Date of Birth
                    (DD-MM-YYYY or YYYY-MM-DD) is required for
                    each student and sets the initial password as DDMMYYYY.
                  </p>
                </div>
              </div>
            </div>

            <div
              className={`rounded-xl border-2 border-dashed p-8 text-center transition ${
                dragActive
                  ? 'border-primary-400 bg-primary-50'
                  : 'border-gray-200 bg-gray-50'
              }`}
              onDragOver={(event) => {
                event.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => {
                setDragActive(false);
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDragActive(false);

                const file =
                  event.dataTransfer.files?.[0];

                if (file) {
                  void handleFile(file);
                }
              }}
            >
              <Upload className="mx-auto h-8 w-8 text-gray-400" />

              <p className="mt-3 font-medium text-gray-700">
                Drop your CSV file here
              </p>

              <p className="mt-1 text-xs text-gray-500">
                or select a CSV file from your computer
              </p>

              <label className="mt-4 inline-flex cursor-pointer">
                <span className="inline-flex items-center gap-2 rounded-lg bg-primary-700 px-4 py-2 text-sm font-medium text-white hover:bg-primary-800">
                  <Upload className="h-4 w-4" />
                  Choose CSV File
                </span>

                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="sr-only"
                  onChange={handleInputChange}
                  disabled={isBusy}
                />
              </label>

              {fileName && (
                <p className="mt-4 text-xs text-gray-600">
                  Selected:{' '}
                  <strong>{fileName}</strong>
                </p>
              )}
            </div>

            <div className="rounded-lg border border-gray-100 bg-white p-4">
              <p className="text-sm font-medium text-primary-900">
                Required CSV columns
              </p>

              <div className="mt-3 flex flex-wrap gap-2">
                {REQUIRED_CSV_HEADERS.map((header) => (
                  <span
                    key={header}
                    className="rounded-md bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-700"
                  >
                    {header}
                  </span>
                ))}
                <span className="rounded-md bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-500">
                  Roll Number (optional)
                </span>
              </div>

              <p className="mt-3 text-xs text-gray-500">
                Example:
                <span className="ml-1 font-mono">
                  Full Name,College Email,Register Number,Department,Year,Section,Date of Birth
                </span>
                {' '}
                <span className="ml-1 text-xs text-gray-400">
                  Roll Number is optional
                </span>
              </p>
            </div>

            {validating && (
              <div className="flex items-center justify-center rounded-lg border border-gray-100 bg-gray-50 p-6">
                <Spinner label="Validating CSV…" />
              </div>
            )}

            {!validating && rows.length > 0 && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <BulkSummaryCard
                    label="Total Rows"
                    value={rows.length}
                    tone="neutral"
                  />

                  <BulkSummaryCard
                    label="Valid Rows"
                    value={validRows.length}
                    tone="success"
                  />

                  <BulkSummaryCard
                    label="Invalid Rows"
                    value={invalidRows.length}
                    tone="error"
                  />
                </div>

                <div className="overflow-x-auto rounded-lg border border-gray-100">
                  <table className="w-full min-w-[1050px] text-left text-sm">
                    <thead className="border-b border-gray-100 bg-gray-50 text-xs uppercase text-gray-500">
                      <tr>
                        <th className="px-4 py-3">Row</th>
                        <th className="px-4 py-3">Full Name</th>
                        <th className="px-4 py-3">Email</th>
                        <th className="px-4 py-3">
                          Register Number
                        </th>
                        <th className="px-4 py-3">Roll Number</th>
                        <th className="px-4 py-3">Department</th>
                        <th className="px-4 py-3">Year</th>
                        <th className="px-4 py-3">Section</th>
                        <th className="px-4 py-3">DOB</th>
                        <th className="px-4 py-3">Validation</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-gray-100">
                      {rows.map((row) => (
                        <tr
                          key={row.rowNumber}
                          className={
                            row.errors.length > 0
                              ? 'bg-error-50/40'
                              : 'hover:bg-gray-50'
                          }
                        >
                          <td className="px-4 py-3 text-gray-500">
                            {row.rowNumber}
                          </td>

                          <td className="px-4 py-3 font-medium text-primary-900">
                            {row.fullName || '—'}
                          </td>

                          <td className="px-4 py-3 text-gray-600">
                            {row.email || '—'}
                          </td>

                          <td className="px-4 py-3 text-gray-600">
                            {row.registerNumber || '—'}
                          </td>

                          <td className="px-4 py-3 text-gray-600">
                            {row.rollNo || '—'}
                          </td>

                          <td className="px-4 py-3 text-gray-600">
                            {row.department || '—'}
                          </td>

                          <td className="px-4 py-3 text-gray-600">
                            {row.year ?? '—'}
                          </td>

                          <td className="px-4 py-3 text-gray-600">
                            {row.section || '—'}
                          </td>

                          <td className="px-4 py-3 text-gray-600">
                            {row.dateOfBirth || '—'}
                          </td>

                          <td className="px-4 py-3">
                            {row.errors.length === 0 ? (
                              <div className="flex items-center gap-1.5 text-success-700">
                                <CheckCircle2 className="h-4 w-4" />
                                <span className="text-xs font-medium">
                                  Valid
                                </span>
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <div className="flex items-center gap-1.5 text-error-700">
                                  <AlertCircle className="h-4 w-4" />
                                  <span className="text-xs font-medium">
                                    Invalid
                                  </span>
                                </div>

                                {row.errors.map(
                                  (message) => (
                                    <p
                                      key={message}
                                      className="text-xs text-error-600"
                                    >
                                      {message}
                                    </p>
                                  ),
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {invalidRows.length > 0 && (
                  <div className="rounded-lg border border-error-100 bg-error-50 p-4 text-sm text-error-700">
                    <p className="font-medium">
                      Import cannot continue yet.
                    </p>

                    <p className="mt-1 text-xs">
                      Fix all invalid rows and upload the
                      corrected CSV. No accounts will be
                      created while validation errors exist.
                    </p>
                  </div>
                )}

                {invalidRows.length === 0 && (
                  <div className="rounded-lg border border-success-100 bg-success-50 p-4 text-sm text-success-700">
                    <p className="font-medium">
                      All rows passed local validation.
                    </p>

                    <p className="mt-1 text-xs">
                      Continue to send these rows sequentially in batches
                      of {CLIENT_BATCH_SIZE} for duplicate checking and
                      account creation. Initial passwords are set from each
                      student's date of birth (DDMMYYYY).
                    </p>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {trackedResults.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-gray-100">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="border-b border-gray-100 bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-4 py-3">Row</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Register Number</th>
                  <th className="px-4 py-3">Roll Number</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">
                {trackedResults.map((result) => {
                  const rowKey = `${result.rowNumber}-${result.registerNumber}`;

                  return (
                    <tr key={rowKey}>
                      <td className="px-4 py-3 text-gray-500">
                        {result.rowNumber}
                      </td>

                      <td className="px-4 py-3">
                        <p className="font-medium text-primary-900">
                          {result.fullName || '—'}
                        </p>
                        <p className="text-xs text-gray-500">
                          {result.email || '—'}
                        </p>
                      </td>

                      <td className="px-4 py-3 text-gray-600">
                        {result.registerNumber || '—'}
                      </td>

                      <td className="px-4 py-3 text-gray-600">
                        {result.rollNo || '—'}
                      </td>

                      <td className="px-4 py-3">
                        {result.outcome === 'created' && (
                          <div className="flex items-center gap-1.5 text-success-700">
                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                            <span className="text-xs font-medium">
                              Created
                            </span>
                          </div>
                        )}
                        {result.outcome === 'failed_rolled_back' && (
                          <div className="flex items-center gap-1.5 text-error-700">
                            <AlertCircle className="h-4 w-4 shrink-0" />
                            <span className="text-xs font-medium">
                              Failed (Rolled back)
                            </span>
                          </div>
                        )}
                        {result.outcome === 'rejected_not_created' && (
                          <div className="flex items-center gap-1.5 text-error-700">
                            <AlertCircle className="h-4 w-4 shrink-0" />
                            <span className="text-xs font-medium">
                              Rejected — Not Created
                            </span>
                          </div>
                        )}
                        {result.outcome === 'failed_cleanup_warning' && (
                          <div className="flex items-center gap-1.5 text-warning-800">
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                            <span className="text-xs font-medium">
                              Cleanup warning
                            </span>
                          </div>
                        )}
                        {result.outcome === 'uncertain' && (
                          <div className="flex items-center gap-1.5 text-warning-800">
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                            <span className="text-xs font-medium">
                              Outcome unknown
                            </span>
                          </div>
                        )}
                        {result.outcome === 'not_submitted' && (
                          <div className="flex items-center gap-1.5 text-gray-500">
                            <Clock className="h-4 w-4 shrink-0" />
                            <span className="text-xs font-medium">
                              Not yet submitted
                            </span>
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 text-xs text-gray-600">
                        {result.message}
                      </td>

                      <td className="px-4 py-3 text-xs text-gray-600">
                        {result.message}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {manualReviewCount > 0 && (
          <div className="rounded-lg border border-error-100 bg-error-50 p-3 text-xs text-error-700">
            {manualReviewCount} {manualReviewCount === 1 ? 'row requires' : 'rows require'} manual review in the Members directory because an outcome was unknown after a timeout/network error or cleanup was incomplete. Do not blindly retry uncertain batches.
          </div>
        )}

        {createdCount > 0 && (
          <div className="rounded-lg border border-warning-100 bg-warning-50 p-3 text-xs text-warning-800">
            Accounts were created with initial passwords derived from each
            student's date of birth (DDMMYYYY format). Share credentials privately
            with each student. Accounts are not emailed automatically.
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-4">
          {completed &&
            notSubmittedCount > 0 &&
            retryableRows.length > 0 &&
            invalidRows.length === 0 && (
            <div className="mr-auto space-y-1">
              <Button
                type="button"
                variant="secondary"
                disabled={isBusy}
                onClick={() => void handleRetryRemaining()}
              >
                <RefreshCw className="h-4 w-4" />
                Retry {retryableRows.length} Not Submitted Rows
              </Button>
              <p className="text-xs text-gray-500">
                Only rows confirmed as not submitted are retried. Created, rejected, and uncertain rows are excluded.
              </p>
            </div>
          )}
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={isBusy}
          >
            {completed ? 'Close' : 'Cancel'}
          </Button>

          {!showResultsView && (
            <Button
              type="button"
              disabled={
                validating ||
                importing ||
                rows.length === 0 ||
                invalidRows.length > 0
              }
              loading={importing}
              title={
                invalidRows.length > 0
                  ? 'Fix all CSV validation errors first.'
                  : 'Send the validated students to the secure backend.'
              }
              onClick={() => void handleImport()}
            >
              <CheckCircle2 className="h-4 w-4" />
              {importing ? 'Importing…' : 'Continue Import'}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

function BulkSummaryCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'neutral' | 'success' | 'error' | 'warning';
}) {
  const classes =
    tone === 'success'
      ? 'border-success-100 bg-success-50 text-success-700'
      : tone === 'error'
        ? 'border-error-100 bg-error-50 text-error-700'
        : tone === 'warning'
          ? 'border-warning-100 bg-warning-50 text-warning-800'
          : 'border-gray-100 bg-gray-50 text-gray-700';

  return (
    <div
      className={`rounded-lg border p-4 ${classes}`}
    >
      <p className="text-xs font-medium uppercase">
        {label}
      </p>

      <p className="mt-1 text-2xl font-semibold">
        {value}
      </p>
    </div>
  );
}

function parseStudentCsv(
  csvText: string,
): BulkStudentRow[] {
  const lines = parseCsvLines(csvText);

  if (lines.length === 0) {
    return [];
  }

  const headers = lines[0].map((header) =>
    header.trim(),
  );

  const normalizedHeaders = headers.map(
    (header) => header.toLowerCase(),
  );

  const requiredIndexes =
    REQUIRED_CSV_HEADERS.map((requiredHeader) => {
      const index =
        normalizedHeaders.indexOf(
          requiredHeader.toLowerCase(),
        );

      if (index === -1) {
        throw new Error(
          `Missing required CSV column: ${requiredHeader}`,
        );
      }

      return index;
    });

  const rollNumberIndex =
    normalizedHeaders.indexOf('roll number');

  const [
    fullNameIndex,
    emailIndex,
    registerNumberIndex,
    departmentIndex,
    yearIndex,
    sectionIndex,
    dobIndex,
  ] = requiredIndexes;

  const seenEmails = new Set<string>();
  const seenRegisterNumbers = new Set<string>();
  const seenRollNos = new Set<string>();

  return lines
    .slice(1)
    .filter((columns) =>
      columns.some(
        (value) => value.trim() !== '',
      ),
    )
    .map((columns, index) => {
      const rowNumber = index + 2;

      const fullName =
        columns[fullNameIndex]?.trim() ?? '';

      const email =
        columns[emailIndex]?.trim().toLowerCase() ?? '';

      const registerNumber =
        columns[registerNumberIndex]?.trim() ?? '';

      const department =
        columns[departmentIndex]?.trim() ?? '';

      const yearText =
        columns[yearIndex]?.trim() ?? '';

      const section =
        columns[sectionIndex]?.trim() ?? '';

      const dateOfBirth =
        columns[dobIndex]?.trim() ?? '';

      const rollNo =
        rollNumberIndex !== -1
          ? (columns[rollNumberIndex]?.trim().toUpperCase() ?? '')
          : '';

      const parsedYear =
        yearText === ''
          ? null
          : Number(yearText);

      const errors: string[] = [];

      if (!fullName) {
        errors.push('Full name is required.');
      }

      if (!email) {
        errors.push('College email is required.');
      } else if (
        !/^9536[0-9]{2}244[0-9]{3}@ritrjpm\.ac\.in$/.test(
          email,
        )
      ) {
        errors.push(
          'Invalid student email format.',
        );
      }

      if (!registerNumber) {
        errors.push(
          'Register number is required.',
        );
      } else if (!/^\d+$/.test(registerNumber)) {
        errors.push(
          'Register number must contain digits only.',
        );
      }

      if (!department) {
        errors.push('Department is required.');
      }

      if (
        parsedYear === null ||
        !Number.isInteger(parsedYear) ||
        parsedYear < 1 ||
        parsedYear > 4
      ) {
        errors.push(
          'Year must be between 1 and 4.',
        );
      }

      if (!section) {
        errors.push('Section is required.');
      }

      const dobPassword = parseDobToDdmmyyyy(dateOfBirth);
      if (!dateOfBirth) {
        errors.push('Date of Birth is required.');
      } else if (!dobPassword) {
        errors.push(
          'Invalid Date of Birth format (use DD-MM-YYYY or YYYY-MM-DD).',
        );
      }

      if (email) {
        if (seenEmails.has(email)) {
          errors.push(
            'Duplicate email in this CSV.',
          );
        }

        seenEmails.add(email);
      }

      if (registerNumber) {
        if (seenRegisterNumbers.has(registerNumber)) {
          errors.push(
            'Duplicate register number in this CSV.',
          );
        }

        seenRegisterNumbers.add(registerNumber);
      }

      if (rollNo) {
        if (seenRollNos.has(rollNo)) {
          errors.push('Duplicate roll number in this CSV.');
        }

        seenRollNos.add(rollNo);
      }

      return {
        rowNumber,
        fullName,
        email,
        registerNumber,
        department,
        year: parsedYear,
        section,
        dateOfBirth,
        rollNo,
        errors,
      };
    });
}

function ProfileEditor({
  profile,
  onClose,
  onSave,
}: {
  profile: ProfileWithMember;
  onClose: () => void;
  onSave: (input: ProfileWriteInput) => Promise<void>;
}) {
  type ProfileEditorFields = ProfileWriteInput & {
    is_active: boolean;
  };

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [fields, setFields] =
    useState<ProfileEditorFields>({
      full_name: profile.full_name,
      phone: profile.phone ?? '',
      department: profile.department ?? '',
      register_number:
        profile.register_number ?? '',
      employee_id:
        profile.employee_id ?? '',
      roll_no: profile.roll_no ?? '',
      year: profile.year ?? null,
      section: profile.section ?? '',
      role: profile.role,
      is_active: profile.is_active,
    });

  const isStudent = fields.role === 'student';

  const roles: RoleId[] = [
    'student',
    'faculty',
    'staff',
    'hod',
    'librarian',
    'admin',
  ];

  const setField = <K extends keyof ProfileEditorFields>(
    name: K,
    value: ProfileEditorFields[K],
  ) =>
    setFields((current) => ({
      ...current,
      [name]: value,
    }));

  async function submit(event: FormEvent) {
    event.preventDefault();

    setSaving(true);
    setFormError('');

    try {
      const fullName = fields.full_name.trim();

      if (!fullName) {
        throw new Error('Full name is required.');
      }

      if (isStudent) {
        const year = Number(fields.year);
        if (
          !Number.isInteger(year) ||
          year < 1 ||
          year > 4
        ) {
          throw new Error(
            'Year must be between 1 and 4.',
          );
        }

        const section = (fields.section ?? '').trim();
        if (!section) {
          throw new Error('Section is required.');
        }
      }

      const input: ProfileWriteInput = {
        full_name: fullName,
        phone: (fields.phone ?? '').trim() || null,
        department: (fields.department ?? '').trim() || null,
        register_number:
          (fields.register_number ?? '').trim() || null,
        employee_id:
          (fields.employee_id ?? '').trim() || null,
        roll_no:
          isStudent
            ? (fields.roll_no ?? '').trim() || null
            : null,
        year: isStudent
          ? Number(fields.year)
          : null,
        section: isStudent
          ? (fields.section ?? '').trim() || null
          : null,
        role: fields.role,
      };

      await onSave(input);

      if (fields.is_active !== profile.is_active) {
        await setMemberActiveStatus(
          profile.id,
          fields.is_active,
        );
      }
    } catch (cause) {
      setFormError(
        cause instanceof Error
          ? cause.message
          : 'Unable to save profile.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Edit Profile"
      onClose={saving ? () => undefined : onClose}
      maxWidth="max-w-xl"
    >
      <form
        onSubmit={(event) => void submit(event)}
        className="space-y-4 p-5"
      >
        {formError && (
          <Feedback
            tone="error"
            message={formError}
            onDismiss={() => setFormError('')}
          />
        )}

        <div className="rounded-lg border border-primary-100 bg-primary-50 p-3 text-sm text-primary-800">
          <p className="font-medium">
            Profile details
          </p>
          <p className="mt-1 text-xs text-primary-700">
            Changes to Role and Account Status take
            effect immediately. Email cannot be changed
            here; contact support to update the login
            email address.
          </p>
        </div>

        <Field label="Full Name *">
          <input
            className="input"
            required
            value={fields.full_name}
            onChange={(e) =>
              setField(
                'full_name',
                e.target.value,
              )
            }
          />
        </Field>

        <Field label="Role *">
          <select
            className="input"
            required
            value={fields.role}
            onChange={(e) =>
              setField(
                'role',
                e.target.value as RoleId,
              )
            }
          >
            {roles.map((role) => (
              <option key={role} value={role}>
                {getRoleLabel(role)}
              </option>
            ))}
          </select>
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone">
            <input
              className="input"
              value={fields.phone ?? ''}
              onChange={(e) =>
                setField('phone', e.target.value)
              }
            />
          </Field>

          <Field label="Department">
            <input
              className="input"
              value={fields.department ?? ''}
              onChange={(e) =>
                setField(
                  'department',
                  e.target.value,
                )
              }
            />
          </Field>

          {isStudent ? (
            <>
              <Field label="Register Number">
                <input
                  className="input"
                  value={fields.register_number ?? ''}
                  onChange={(e) =>
                    setField(
                      'register_number',
                      e.target.value,
                    )
                  }
                />
              </Field>

              <Field label="Roll Number">
                <input
                  className="input"
                  value={fields.roll_no ?? ''}
                  onChange={(e) =>
                    setField(
                      'roll_no',
                      e.target.value.toUpperCase(),
                    )
                  }
                  placeholder="e.g., 24CB043"
                />
                <p className="mt-1 text-xs text-gray-500">
                  Optional college ID card barcode. Stored uppercase.
                </p>
              </Field>

              <Field label="Year *">
                <select
                  className="input"
                  required
                  value={String(
                    fields.year ?? '1',
                  )}
                  onChange={(e) =>
                    setField(
                      'year',
                      Number(e.target.value),
                    )
                  }
                >
                  <option value="1">1st Year</option>
                  <option value="2">2nd Year</option>
                  <option value="3">3rd Year</option>
                  <option value="4">4th Year</option>
                </select>
              </Field>

              <Field label="Section *">
                <input
                  className="input"
                  required
                  value={fields.section ?? ''}
                  onChange={(e) =>
                    setField(
                      'section',
                      e.target.value,
                    )
                  }
                  placeholder="Example: A"
                />
              </Field>
            </>
          ) : (
            <Field label="Employee ID">
              <input
                className="input"
                value={fields.employee_id ?? ''}
                onChange={(e) =>
                  setField(
                    'employee_id',
                    e.target.value,
                  )
                }
              />
            </Field>
          )}
        </div>

        <Field label="Account Status">
          <select
            className="input"
            value={fields.is_active ? 'active' : 'inactive'}
            onChange={(e) =>
              setField(
                'is_active',
                e.target.value === 'active',
              )
            }
          >
            <option value="active">Active</option>
            <option value="inactive">
              Inactive (block login)
            </option>
          </select>
          <p className="mt-1 text-xs text-gray-500">
            Changing status blocks or restores login and
            library membership access. Existing loans,
            fines, and history are preserved.
          </p>
        </Field>

        <div className="flex justify-end gap-3 pt-2">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </Button>

          <Button
            type="submit"
            loading={saving}
          >
            Save profile
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function MemberEditor({
  profile,
  onClose,
  onSave,
}: {
  profile: ProfileWithMember;
  onClose: () => void;
  onSave: (input: MemberWriteInput) => Promise<void>;
}) {
  type MemberEditorFields = MemberWriteInput & {
    date_of_birth: string;
  };

  const defaultType = profile.role;

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [fields, setFields] =
    useState<MemberEditorFields>({
      member_code:
        profile.member?.member_code ??
        profile.register_number ??
        profile.employee_id ??
        '',
      membership_type:
        profile.member?.membership_type ??
        defaultType,
      max_books:
        profile.member?.max_books ??
        (profile.role === 'student' ? 2 : 3),
      membership_date:
        profile.member?.membership_date ??
        new Date().toISOString().split('T')[0],
      expiry_date:
        profile.member?.expiry_date ?? '',
      is_active:
        profile.member?.is_active ?? true,
      date_of_birth:
        profile.member?.date_of_birth ?? '',
    });

  const setField = <K extends keyof MemberEditorFields>(
    name: K,
    value: MemberEditorFields[K],
  ) =>
    setFields((current) => ({
      ...current,
      [name]: value,
    }));

  async function submit(event: FormEvent) {
    event.preventDefault();

    setSaving(true);
    setFormError('');

    try {
      const dobPassword = parseDobToDdmmyyyy(fields.date_of_birth);
      if (!dobPassword) {
        throw new Error(
          'Date of Birth is required and must be a valid date (DD-MM-YYYY or YYYY-MM-DD).',
        );
      }

      await onSave({
        ...fields,
        expiry_date:
          fields.expiry_date || null,
        date_of_birth:
          fields.date_of_birth,
        is_active:
          profile.member?.is_active ?? true,
      });
    } catch (cause) {
      setFormError(
        cause instanceof Error
          ? cause.message
          : 'Unable to save membership.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={
        profile.member
          ? 'Edit Library Membership'
          : 'Create Library Membership'
      }
      onClose={saving ? () => undefined : onClose}
    >
      <form
        onSubmit={(event) => void submit(event)}
        className="space-y-4 p-5"
      >
        {formError && (
          <Feedback
            tone="error"
            message={formError}
            onDismiss={() => setFormError('')}
          />
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Member Code *">
            <input
              className="input"
              required
              value={fields.member_code}
              onChange={(e) =>
                setField(
                  'member_code',
                  e.target.value,
                )
              }
            />
          </Field>

          <Field label="Membership Type *">
            <select
              className="input"
              required
              value={fields.membership_type}
              onChange={(e) =>
                setField(
                  'membership_type',
                  e.target.value as MemberWriteInput['membership_type'],
                )
              }
            >
              <option value="student">Student</option>
              <option value="faculty">Faculty</option>
              <option value="staff">Staff</option>
              <option value="hod">HOD</option>
              <option value="librarian">Librarian</option>
            </select>
          </Field>

          <Field label="Max Books *">
            <input
              className="input"
              type="number"
              min="1"
              required
              value={fields.max_books}
              onChange={(e) =>
                setField(
                  'max_books',
                  Number(e.target.value),
                )
              }
            />
          </Field>

          <Field label="Membership Date *">
            <input
              className="input"
              type="date"
              required
              value={fields.membership_date}
              onChange={(e) =>
                setField(
                  'membership_date',
                  e.target.value,
                )
              }
            />
          </Field>

          <Field label="Date of Birth *">
            <input
              className="input"
              type="date"
              required
              value={fields.date_of_birth}
              onChange={(e) =>
                setField(
                  'date_of_birth',
                  e.target.value,
                )
              }
            />
            <p className="mt-1 text-xs text-gray-500">
              Used to derive the initial DDMMYYYY
              password for first-time sign-in.
            </p>
          </Field>

          <Field label="Expiry Date">
            <input
              className="input"
              type="date"
              value={fields.expiry_date ?? ''}
              onChange={(e) =>
                setField(
                  'expiry_date',
                  e.target.value,
                )
              }
            />
          </Field>

          <div className="rounded-lg border border-gray-100 bg-gray-50 p-3 text-xs text-gray-600">
            <p className="font-medium text-gray-700">
              Account status
            </p>

            <p className="mt-1">
              {profile.is_active
                ? 'Active. Use the Deactivate Account action in the Members list to block login and deactivate the membership.'
                : 'Inactive. Use the Reactivate Account action in the Members list to restore login and membership access.'}
            </p>
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </Button>

          <Button
            type="submit"
            loading={saving}
          >
            {profile.member
              ? 'Save membership'
              : 'Create membership'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ProfileDetails({
  profile,
  canManageMembership,
  canEditProfiles,
  canManageAccountStatus,
  changingStatus,
  onClose,
  onEditProfile,
  onManageMember,
  onChangeStatus,
}: {
  profile: ProfileWithMember;
  canManageMembership: boolean;
  canEditProfiles: boolean;
  canManageAccountStatus: boolean;
  changingStatus: boolean;
  onClose: () => void;
  onEditProfile: () => void;
  onManageMember: () => void;
  onChangeStatus: () => void;
}) {
  const isAdministrator = profile.role === 'admin';

  return (
    <Modal
      title="User Details"
      onClose={onClose}
    >
      <div className="space-y-6 p-5">
        <div>
          <h4 className="mb-3 border-b border-gray-100 pb-2 font-medium text-primary-900">
            User Profile
          </h4>

          <div className="grid gap-4 text-sm sm:grid-cols-2">
            <Detail
              label="Full Name"
              value={profile.full_name || '—'}
            />

            <Detail
              label="Email"
              value={profile.email}
            />

            <Detail
              label="Role"
              value={getRoleLabel(profile.role)}
            />

            <Detail
              label="Department"
              value={profile.department ?? '—'}
            />

            <Detail
              label="Phone"
              value={profile.phone ?? '—'}
            />

            <Detail
              label="Register / Employee ID"
              value={
                profile.register_number ??
                profile.employee_id ??
                '—'
              }
            />

            {profile.role === 'student' && profile.roll_no && (
              <Detail label="Roll Number" value={profile.roll_no} />
            )}

            {profile.role === 'student' && (
              <>
                <Detail
                  label="Year"
                  value={
                    profile.year?.toString() ?? '—'
                  }
                />

                <Detail
                  label="Section"
                  value={profile.section ?? '—'}
                />
              </>
            )}

            <Detail
              label="Account Status"
              value={
                profile.is_active
                  ? 'Active'
                  : 'Inactive'
              }
            />
          </div>
        </div>

        <div>
          <div className="mb-3 flex items-center justify-between border-b border-gray-100 pb-2">
            <h4 className="font-medium text-primary-900">
              Library Membership
            </h4>

            {canManageMembership &&
              !isAdministrator && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={onManageMember}
                >
                  {profile.member
                    ? 'Edit Membership'
                    : 'Add to Library'}
                </Button>
              )}
          </div>

          {profile.member ? (
            <div className="grid gap-4 text-sm sm:grid-cols-2">
              <Detail
                label="Member Code"
                value={profile.member.member_code}
              />

              <Detail
                label="Type"
                value={
                  profile.member.membership_type
                    .charAt(0)
                    .toUpperCase() +
                  profile.member.membership_type.slice(1)
                }
              />

              <Detail
                label="Status"
                value={
                  profile.member.is_active
                    ? 'Active'
                    : 'Inactive'
                }
              />

              <Detail
                label="Max Books"
                value={profile.member.max_books.toString()}
              />

              <Detail
                label="Member Since"
                value={
                  profile.member.membership_date
                }
              />

              <Detail
                label="Expiry Date"
                value={
                  profile.member.expiry_date ??
                  'No expiry'
                }
              />
            </div>
          ) : (
            <EmptyState
              title="Not a member"
              description="This user does not have a library membership."
            />
          )}
        </div>

        {canManageAccountStatus &&
          !isAdministrator && (
            <div className="rounded-lg border border-gray-100 bg-gray-50 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium text-primary-900">
                    Account Access
                  </p>

                  <p className="mt-1 text-xs text-gray-500">
                    {profile.is_active
                      ? 'The user can currently log in.'
                      : 'The user cannot currently log in.'}
                  </p>
                </div>

                <Button
                  variant={
                    profile.is_active
                      ? 'secondary'
                      : 'primary'
                  }
                  onClick={onChangeStatus}
                  loading={changingStatus}
                  disabled={changingStatus}
                >
                  {profile.is_active ? (
                    <>
                      <UserX className="h-4 w-4" />
                      Deactivate Account
                    </>
                  ) : (
                    <>
                      <UserCheck className="h-4 w-4" />
                      Reactivate Account
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

        {isAdministrator && (
          <div className="rounded-lg border border-error-100 bg-error-50 p-4">
            <p className="font-medium text-error-700">
              Administrator account
            </p>

            <p className="mt-1 text-xs text-error-600">
              The sole Administrator cannot be
              deactivated, deleted, or changed into
              another role.
            </p>
          </div>
        )}

        <div className="flex justify-end gap-3 pt-2">
          {canEditProfiles &&
            !isAdministrator && (
              <Button
                variant="secondary"
                onClick={onEditProfile}
              >
                Edit profile
              </Button>
            )}

          <Button onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}