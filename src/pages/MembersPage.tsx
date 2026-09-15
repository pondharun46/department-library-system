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
  X,
  BookOpen,
  UserX,
  UserCheck,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Spinner } from '@/components/ui/Spinner';
import { useAuth } from '@/hooks/useAuth';
import { getRoleLabel } from '@/lib/permissions';
import {
  getMembers,
  createMemberRecord,
  updateMemberRecord,
  updateProfileRecord,
  provisionMember,
  setMemberActiveStatus,
  bulkImportStudents,
  type BulkStudentImportResult,
  type ProvisionMemberInput,
} from '@/services/members';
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
];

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

  const [showAddMember, setShowAddMember] = useState(false);

  const [showBulkImport, setShowBulkImport] =
    useState(false);

  const [changingStatusProfileId, setChangingStatusProfileId] =
    useState<string | null>(null);

  /*
   * Existing membership management remains available to
   * Administrator/Librarian so existing membership functionality
   * is not unnecessarily broken.
   *
   * Complete account activation/deactivation is restricted
   * to the Administrator.
   */
  const canManageMembership = Boolean(
    currentUser &&
      ['admin', 'librarian'].includes(currentUser.role),
  );

  const canCreateMembers = currentUser?.role === 'admin';
  const canEditProfiles = currentUser?.role === 'admin';
  const canManageAccountStatus = currentUser?.role === 'admin';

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
        p.register_number?.toLowerCase().includes(q);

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

  const showSuccess = (message: string) => {
    setError('');
    setNotice(message);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-primary-900">
            Members
          </h2>

          <p className="mt-1 text-sm text-gray-500">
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

      <Card>
        <CardBody>
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_13rem_11rem_auto]">
            <input
              className="input"
              value={filters.query}
              onChange={(e) =>
                setFilters((v) => ({
                  ...v,
                  query: e.target.value,
                }))
              }
              placeholder="Search name, email, or ID"
              aria-label="Search members"
            />

            <select
              className="input"
              value={filters.role}
              onChange={(e) =>
                setFilters((v) => ({
                  ...v,
                  role: e.target.value as RoleId | '',
                }))
              }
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
              onChange={(e) =>
                setFilters((v) => ({
                  ...v,
                  memberStatus:
                    e.target.value as MembersListFilters['memberStatus'],
                }))
              }
              aria-label="Filter by membership status"
            >
              <option value="all">All statuses</option>
              <option value="member">Library Member</option>
              <option value="not_member">Not a Member</option>
            </select>

            <select
              className="input"
              value={filters.status}
              onChange={(e) =>
                setFilters((v) => ({
                  ...v,
                  status:
                    e.target.value as MembersListFilters['status'],
                }))
              }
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
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Users & Members"
          subtitle={`${profiles.length} ${
            profiles.length === 1 ? 'user' : 'users'
          } found`}
          action={
            <div className="flex flex-wrap items-center justify-end gap-2">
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
            <div className="flex min-h-64 items-center justify-center">
              <Spinner label="Loading members…" />
            </div>
          ) : profiles.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No users found"
              description="Try a different search or filter."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px] text-left text-sm">
                <thead className="border-y border-gray-100 bg-gray-50 text-xs uppercase text-gray-500">
                  <tr>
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

                <tbody className="divide-y divide-gray-100">
                  {profiles.map((p) => {
                    const changingStatus =
                      changingStatusProfileId === p.id;

                    const isAdministrator =
                      p.role === 'admin';

                    return (
                      <tr
                        key={p.id}
                        className="hover:bg-gray-50"
                      >
                        <td className="px-5 py-4">
                          <p className="font-medium text-primary-900">
                            {p.full_name || 'Unnamed User'}
                          </p>

                          <p className="mt-0.5 text-xs text-gray-500">
                            {p.email}
                          </p>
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

                        <td className="px-5 py-4 text-gray-600">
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

                              <span className="text-xs text-gray-500">
                                {p.member.member_code}
                              </span>
                            </div>
                          ) : (
                            <span className="text-gray-400">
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
                                  label={
                                    p.is_active
                                      ? 'Deactivate account'
                                      : 'Reactivate account'
                                  }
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
            const result = await provisionMember(input);

            setShowAddMember(false);

            const initialPassword =
              typeof result?.initialPassword === 'string'
                ? result.initialPassword
                : null;

            if (initialPassword) {
              showSuccess(
                `Member created successfully. Initial password: ${initialPassword}`,
              );
            } else {
              showSuccess(
                'Member created successfully.',
              );
            }

            await loadData();
          }}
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
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={onClick}
      aria-label={label}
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
    registerNumber: '',
    year: '1',
    section: '',
    employeeId: '',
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

      if (!fullName) {
        throw new Error('Full name is required.');
      }

      if (!email) {
        throw new Error('Email is required.');
      }

      if (!department) {
        throw new Error('Department is required.');
      }

      const input: ProvisionMemberInput = {
        fullName,
        email,
        role,
        department,
      };

      if (isStudent) {
        const registerNumber =
          fields.registerNumber.trim();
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
  const [importResult, setImportResult] =
    useState<BulkStudentImportResult | null>(null);

  const validRows = rows.filter(
    (row) => row.errors.length === 0,
  );

  const invalidRows = rows.filter(
    (row) => row.errors.length > 0,
  );

  const handleFile = async (file: File) => {
    setFormError('');
    setImportResult(null);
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

  const handleImport = async () => {
    if (
      validating ||
      importing ||
      rows.length === 0 ||
      invalidRows.length > 0
    ) {
      return;
    }

    setFormError('');
    setImporting(true);

    try {
      const importRows = validRows.map((row) => ({
        fullName: row.fullName,
        email: row.email,
        registerNumber: row.registerNumber,
        department: row.department,
        year: row.year as number,
        section: row.section,
      }));

      const result = await bulkImportStudents(importRows);

      setImportResult(result);
      await onImported();
    } catch (cause) {
      setFormError(
        cause instanceof Error
          ? cause.message
          : 'Unable to import students.',
      );
    } finally {
      setImporting(false);
    }
  };

  const isBusy = validating || importing;
  const completed = importResult !== null;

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

        {importResult && (
          <div
            className={`rounded-lg border p-4 ${
              importResult.success
                ? 'border-success-100 bg-success-50 text-success-700'
                : 'border-error-100 bg-error-50 text-error-700'
            }`}
          >
            <div className="flex items-start gap-3">
              {importResult.success ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              ) : (
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
              )}

              <div>
                <p className="font-medium">
                  {importResult.success
                    ? 'Student import completed successfully.'
                    : 'Student import completed with errors.'}
                </p>

                <p className="mt-1 text-xs">
                  {importResult.successCount} of{' '}
                  {importResult.totalRows} students were created.
                  {importResult.failureCount > 0 && (
                    <> {importResult.failureCount} failed.</>
                  )}
                </p>
              </div>
            </div>
          </div>
        )}

        {!completed && (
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
                    any account is created.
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
              </div>

              <p className="mt-3 text-xs text-gray-500">
                Example:
                <span className="ml-1 font-mono">
                  Full Name,College Email,Register Number,Department,Year,Section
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
                  <table className="w-full min-w-[1000px] text-left text-sm">
                    <thead className="border-b border-gray-100 bg-gray-50 text-xs uppercase text-gray-500">
                      <tr>
                        <th className="px-4 py-3">Row</th>
                        <th className="px-4 py-3">Full Name</th>
                        <th className="px-4 py-3">Email</th>
                        <th className="px-4 py-3">
                          Register Number
                        </th>
                        <th className="px-4 py-3">Department</th>
                        <th className="px-4 py-3">Year</th>
                        <th className="px-4 py-3">Section</th>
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
                            {row.department || '—'}
                          </td>

                          <td className="px-4 py-3 text-gray-600">
                            {row.year ?? '—'}
                          </td>

                          <td className="px-4 py-3 text-gray-600">
                            {row.section || '—'}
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
                      Continue to securely send these rows
                      to the backend for duplicate checking
                      and account creation.
                    </p>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {importResult && importResult.results.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-gray-100">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="border-b border-gray-100 bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-4 py-3">Row</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Register Number</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Initial Password</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">
                {importResult.results.map((result) => (
                  <tr key={`${result.rowNumber}-${result.registerNumber}`}>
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

                    <td className="px-4 py-3">
                      {result.success ? (
                        <div className="flex items-center gap-1.5 text-success-700">
                          <CheckCircle2 className="h-4 w-4" />
                          <span className="text-xs font-medium">
                            Created
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-error-700">
                          <AlertCircle className="h-4 w-4" />
                          <span className="text-xs font-medium">
                            Failed
                          </span>
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3 font-mono text-gray-700">
                      {result.initialPassword ?? '—'}
                    </td>

                    <td className="px-4 py-3 text-xs text-gray-600">
                      {result.error ??
                        (result.success
                          ? 'Account, profile, and library membership created.'
                          : 'Unable to create student.')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex justify-end gap-3 border-t border-gray-100 pt-4">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={isBusy}
          >
            {completed ? 'Close' : 'Cancel'}
          </Button>

          {!completed && (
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
  tone: 'neutral' | 'success' | 'error';
}) {
  const classes =
    tone === 'success'
      ? 'border-success-100 bg-success-50 text-success-700'
      : tone === 'error'
        ? 'border-error-100 bg-error-50 text-error-700'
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

  const [
    fullNameIndex,
    emailIndex,
    registerNumberIndex,
    departmentIndex,
    yearIndex,
    sectionIndex,
  ] = requiredIndexes;

  const seenEmails = new Set<string>();
  const seenRegisterNumbers = new Set<string>();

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

      return {
        rowNumber,
        fullName,
        email,
        registerNumber,
        department,
        year: parsedYear,
        section,
        errors,
      };
    });
}

function parseCsvLines(
  csvText: string,
): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentValue = '';
  let insideQuotes = false;

  const text = csvText.replace(/^\uFEFF/, '');

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    const nextCharacter = text[index + 1];

    if (character === '"') {
      if (insideQuotes && nextCharacter === '"') {
        currentValue += '"';
        index += 1;
      } else {
        insideQuotes = !insideQuotes;
      }

      continue;
    }

    if (character === ',' && !insideQuotes) {
      currentRow.push(currentValue);
      currentValue = '';
      continue;
    }

    if (
      (character === '\n' ||
        character === '\r') &&
      !insideQuotes
    ) {
      if (
        character === '\r' &&
        nextCharacter === '\n'
      ) {
        index += 1;
      }

      currentRow.push(currentValue);
      currentValue = '';

      rows.push(currentRow);
      currentRow = [];

      continue;
    }

    currentValue += character;
  }

  if (
    currentValue.length > 0 ||
    currentRow.length > 0
  ) {
    currentRow.push(currentValue);
    rows.push(currentRow);
  }

  return rows;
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
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [fields, setFields] =
    useState<ProfileWriteInput>({
      full_name: profile.full_name,
      phone: profile.phone ?? '',
      department: profile.department ?? '',
      register_number:
        profile.register_number ?? '',
      employee_id:
        profile.employee_id ?? '',
    });

  const setField = (
    name: keyof ProfileWriteInput,
    value: string,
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
      await onSave(fields);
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

          <Field label="Register Number (Student)">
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

          <Field label="Employee ID (Staff/Faculty)">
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
  const defaultType = profile.role;

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [fields, setFields] =
    useState<MemberWriteInput>({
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
    });

  const setField = <
    K extends keyof MemberWriteInput,
  >(
    name: K,
    value: MemberWriteInput[K],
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
      await onSave({
        ...fields,
        expiry_date:
          fields.expiry_date || null,
        /*
         * Complete account activation/deactivation is
         * handled through manage-member-status.
         */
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