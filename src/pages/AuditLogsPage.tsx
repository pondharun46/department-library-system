import { useEffect, useState } from 'react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  createAuditLog,
  getAllAuditLogs,
  getAuditLogs,
  MAX_AUDIT_LOG_EXPORT_ROWS,
  type AuditLog,
} from '@/services/auditLogs';
import { downloadCsv } from '@/lib/csv';
import { useAuth } from '@/hooks/useAuth';
import {
  ClipboardList,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Search,
  Download,
} from 'lucide-react';

const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;
type PageSize = (typeof PAGE_SIZE_OPTIONS)[number];

interface AuditLogFilterValues {
  action: string;
  entity_type: string;
  user_id: string;
}

const emptyFilters: AuditLogFilterValues = {
  action: '',
  entity_type: '',
  user_id: '',
};

const ACTION_LABELS: Record<string, string> = {
  create_book: 'Created book',
  update_book: 'Updated book',
  delete_book: 'Deleted book',
  bulk_import_books: 'Bulk imported books',
  create_member: 'Created member',
  update_member: 'Updated member',
  update_profile: 'Updated profile',
  delete_member: 'Deleted member',
  reissue_invitation: 'Reissued invitation',
  provision_member: 'Provisioned member',
  self_renew_book: 'Self-renewed book',
  issue_book: 'Issued book',
  fulfill_reservation: 'Fulfilled reservation',
  renew_book: 'Renewed book',
  return_book: 'Returned book',
  return_book_with_condition: 'Returned book',
  notify_reservation_available: 'Notified reservation available',
  verify_replacement_copy: 'Verified replacement copy',
  replacement_copy_pending: 'Replacement copy pending',
  export_csv: 'Exported CSV',
  update_notification_settings: 'Updated notification settings',
  bulk_import_reports: 'Bulk imported reports',
  password_reset_completed: 'Password reset completed',
};

const ENTITY_LABELS: Record<string, string> = {
  book: 'Book',
  member: 'Member',
  loan: 'Loan',
  reservation: 'Reservation',
  audit_log: 'Audit log',
  report: 'Report',
  notification: 'Notification',
};

function labelFor(key: string | null | undefined): string {
  if (!key) return '—';
  return ENTITY_LABELS[key] ?? key.replace(/[_-]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action.replace(/[_-]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function maskUuid(value: string | null | undefined): string {
  if (!value) return '—';
  if (value.length <= 8) return value;
  return `${value.slice(0, 8)}…`;
}

function detailsSummary(details: Record<string, unknown> | null | undefined, action: string): string {
  if (!details) return '—';

    const lines: string[] = [];

    const has = (key: string): boolean => key in details && details[key] !== null && details[key] !== undefined && details[key] !== '';

  switch (action) {
    case 'create_book':
    case 'update_book': {
      if (has('title')) lines.push(`Title: ${details.title}`);
      if (has('book_code')) lines.push(`Code: ${details.book_code}`);
      break;
    }
    case 'delete_book': {
      if (has('book_code')) lines.push(`Code: ${details.book_code}`);
      if (has('title')) lines.push(`Title: ${details.title}`);
      break;
    }
    case 'bulk_import_books': {
      if (has('imported_count')) lines.push(`Imported: ${details.imported_count} books`);
      if (has('failed_count') && Number(details.failed_count) > 0) {
        lines.push(`Failed: ${details.failed_count}`);
      }
      break;
    }
    case 'create_member':
    case 'update_member':
    case 'update_profile': {
      if (has('full_name')) lines.push(`Name: ${details.full_name}`);
      if (has('email')) lines.push(`Email: ${details.email}`);
      if (has('role')) lines.push(`Role: ${details.role}`);
      if (has('department')) lines.push(`Dept: ${details.department}`);
      break;
    }
    case 'delete_member': {
      if (has('full_name')) lines.push(`Name: ${details.full_name}`);
      if (has('email')) lines.push(`Email: ${details.email}`);
      break;
    }
    case 'reissue_invitation': {
      if (has('email')) lines.push(`Email: ${details.email}`);
      if (has('verification_type')) lines.push(`Type: ${details.verification_type}`);
      break;
    }
    case 'provision_member': {
      if (has('full_name')) lines.push(`Name: ${details.full_name}`);
      if (has('email')) lines.push(`Email: ${details.email}`);
      if (has('role')) lines.push(`Role: ${details.role}`);
      break;
    }
    case 'self_renew_book': {
      if (has('new_due_date')) lines.push(`New due date: ${details.new_due_date}`);
      if (has('renewal_count') !== undefined) {
        lines.push(`Renewal: ${details.renewal_count}`);
      }
      break;
    }
    case 'issue_book': {
      if (has('due_date')) lines.push(`Due: ${details.due_date}`);
      break;
    }
    case 'fulfill_reservation': {
      break;
    }
    case 'renew_book': {
      if (has('new_due_date')) lines.push(`New due date: ${details.new_due_date}`);
      break;
    }
    case 'return_book': {
      if (has('condition')) lines.push(`Condition: ${details.condition}`);
      break;
    }
    case 'return_book_with_condition': {
      if (has('condition')) lines.push(`Condition: ${details.condition}`);
      if (has('resolution')) lines.push(`Resolution: ${details.resolution}`);
      if (has('charge_amount') !== undefined) {
        lines.push(`Charge: $${Number(details.charge_amount).toFixed(2)}`);
      }
      break;
    }
    case 'notify_reservation_available': {
      if (has('reservation_expires_at')) {
        lines.push(`Expires: ${details.reservation_expires_at}`);
      }
      break;
    }
    case 'verify_replacement_copy': {
      break;
    }
    case 'replacement_copy_pending': {
      break;
    }
    case 'export_csv': {
      if (has('filename')) lines.push(`File: ${details.filename}`);
      if (has('row_count') !== undefined) {
        lines.push(`Rows: ${details.row_count}`);
      }
      if (has('truncated') && details.truncated === true) {
        lines.push('Truncated');
      }
      break;
    }
    case 'update_notification_settings': {
      if (has('email_enabled') !== undefined) {
        lines.push(`Email: ${details.email_enabled ? 'on' : 'off'}`);
      }
      break;
    }
    case 'bulk_import_reports': {
      if (has('imported_count')) lines.push(`Imported: ${details.imported_count} reports`);
      break;
    }
    case 'password_reset_completed': {
      lines.push('Password reset completed');
      break;
    }
    default: {
      const entries = Object.entries(details);
      if (entries.length === 0) return '—';
      for (const [key, value] of entries) {
        if (value === null || value === undefined || value === '') continue;
        const displayKey = key.replace(/[_-]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
        lines.push(`${displayKey}: ${String(value)}`);
      }
      break;
    }
  }

  return lines.length > 0 ? lines.join(' · ') : '—';
}

export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(50);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draftFilters, setDraftFilters] =
    useState<AuditLogFilterValues>(emptyFilters);
  const [appliedFilters, setAppliedFilters] =
    useState<AuditLogFilterValues>(emptyFilters);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const { profile } = useAuth();

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasActiveFilters =
    Boolean(appliedFilters.action.trim()) ||
    Boolean(appliedFilters.entity_type.trim()) ||
    Boolean(appliedFilters.user_id.trim());

  async function loadAuditLogs(
    filters: AuditLogFilterValues,
    nextPage: number,
    nextPageSize: PageSize,
  ) {
    try {
      setLoading(true);
      setError(null);

      const result = await getAuditLogs(
        {
          action: filters.action.trim() || null,
          entity_type: filters.entity_type.trim() || null,
          user_id: filters.user_id.trim() || null,
        },
        nextPage,
        nextPageSize,
      );

      setLogs(result.logs);
      setTotal(result.total);
      setPage(result.page);
      setPageSize(result.pageSize as PageSize);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load audit logs.'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAuditLogs(emptyFilters, 1, 50);
  }, []);

  function handleApplyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAppliedFilters(draftFilters);
    void loadAuditLogs(draftFilters, 1, pageSize);
  }

  function handleClearFilters() {
    setDraftFilters(emptyFilters);
    setAppliedFilters(emptyFilters);
    void loadAuditLogs(emptyFilters, 1, pageSize);
  }

  function handlePageChange(nextPage: number) {
    const boundedPage = Math.min(Math.max(1, nextPage), totalPages);

    if (boundedPage !== page) {
      void loadAuditLogs(appliedFilters, boundedPage, pageSize);
    }
  }

  async function handleExportAuditLogs() {
    if (exporting || total === 0) {
      return;
    }

    setExporting(true);
    setNotice(null);

    try {
      const allLogs = await getAllAuditLogs({
        action: appliedFilters.action.trim() || null,
        entity_type: appliedFilters.entity_type.trim() || null,
        user_id: appliedFilters.user_id.trim() || null,
      });

      const filename = downloadCsv(
        'audit-logs',
        ['Date & Time', 'Action', 'Entity Type', 'Entity ID', 'User ID', 'Details'],
        allLogs.map((log) => [
          log.created_at,
          log.action,
          log.entity_type,
          log.entity_id,
          log.user_id,
          log.details ? JSON.stringify(log.details) : '',
        ]),
      );

      const truncated = allLogs.length >= MAX_AUDIT_LOG_EXPORT_ROWS;

      setNotice(
        `Exported ${allLogs.length} audit log${
          allLogs.length === 1 ? '' : 's'
        } to CSV (${filename}).${
          truncated
            ? ` Export limited to the first ${MAX_AUDIT_LOG_EXPORT_ROWS.toLocaleString()} matching rows.`
            : ''
        }`,
      );

      void createAuditLog({
        action: 'export_csv',
        entity_type: 'audit_log',
        entity_id: null,
        details: {
          filename,
          row_count: allLogs.length,
          truncated,
          filters: { ...appliedFilters },
        },
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to export audit logs.',
      );
    } finally {
      setExporting(false);
    }
  }

  function handlePageSizeChange(nextPageSize: PageSize) {
    setPageSize(nextPageSize);
    void loadAuditLogs(appliedFilters, 1, nextPageSize);
  }

  if (
    profile?.role === 'hod' ||
    profile?.role === 'faculty' ||
    profile?.role === 'student'
  ) {
    return (
      <div className="space-y-6">
        <EmptyState
          icon={AlertCircle}
          title="Access Denied"
          description="You do not have permission to view audit logs."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-2xl font-semibold text-primary-900">
          Audit Logs
        </h2>

        <p className="mt-1 text-sm text-gray-500">
          View and monitor important activities performed in the library system.
        </p>
      </div>

      {notice && (
        <div className="rounded-lg border border-success-200 bg-success-50 px-4 py-3 text-sm text-success-700">
          {notice}
        </div>
      )}

      <Card>
        <CardBody className="border-b border-gray-100">
          <p className="mb-3 text-sm font-medium text-gray-700">
            Filter audit logs
          </p>

          <form
            className="grid gap-3 md:grid-cols-[1fr_1fr_1fr_auto_auto]"
            onSubmit={handleApplyFilters}
          >
            <input
              className="input"
              value={draftFilters.action}
              onChange={(event) =>
                setDraftFilters((current) => ({
                  ...current,
                  action: event.target.value,
                }))
              }
              placeholder="Action (e.g. create_book)"
              aria-label="Filter by action"
            />

            <input
              className="input"
              value={draftFilters.entity_type}
              onChange={(event) =>
                setDraftFilters((current) => ({
                  ...current,
                  entity_type: event.target.value,
                }))
              }
              placeholder="Entity type (e.g. book)"
              aria-label="Filter by entity type"
            />

            <input
              className="input"
              value={draftFilters.user_id}
              onChange={(event) =>
                setDraftFilters((current) => ({
                  ...current,
                  user_id: event.target.value,
                }))
              }
              placeholder="User ID"
              aria-label="Filter by user ID"
            />

            <Button type="submit" loading={loading} aria-label="Apply filters">
              <Search className="h-4 w-4" />
              Apply
            </Button>

            <Button
              type="button"
              variant="secondary"
              onClick={handleClearFilters}
              disabled={loading || !hasActiveFilters}
              aria-label="Clear filters"
            >
              <RotateCcw className="h-4 w-4" />
              Clear
            </Button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={`Audit Logs${total > 0 ? ` (${total})` : ''}`}
          subtitle={
            total > 0
              ? `Page ${page} of ${totalPages} · showing ${logs.length} of ${total} results`
              : undefined
          }
          action={
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void handleExportAuditLogs()}
              disabled={loading || exporting || total === 0}
              loading={exporting}
            >
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
          }
        />

        <CardBody>
          {loading ? (
            <div className="flex justify-center py-12">
              <Spinner />
            </div>
          ) : error ? (
            <div className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <AlertCircle className="h-5 w-5" />
              <span>{error}</span>
            </div>
          ) : logs.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title={hasActiveFilters ? 'No matching audit logs' : 'No audit logs'}
              description={
                hasActiveFilters
                  ? 'No audit activities match the current filters. Try clearing them.'
                  : 'There are currently no audit activities to display.'
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead>
                  <tr className="text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                    <th className="px-4 py-3">Date & Time</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Entity Type</th>
                    <th className="px-4 py-3">Entity ID</th>
                    <th className="px-4 py-3">User ID</th>
                    <th className="px-4 py-3">Details</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100">
                  {logs.map((log) => {
                    const summary = detailsSummary(log.details, log.action);

                    return (
                      <tr key={log.id} className="text-sm text-gray-700">
                        <td className="whitespace-nowrap px-4 py-3">
                          {new Date(log.created_at).toLocaleString()}
                        </td>

                        <td className="px-4 py-3 font-medium text-gray-900">
                          {actionLabel(log.action)}
                        </td>

                        <td className="px-4 py-3">
                          {labelFor(log.entity_type)}
                        </td>

                        <td className="px-4 py-3 font-mono text-xs">
                          {maskUuid(log.entity_id)}
                        </td>

                        <td className="px-4 py-3 font-mono text-xs">
                          {maskUuid(log.user_id)}
                        </td>

                        <td className="max-w-xs px-4 py-3">
                          {summary !== '—' ? (
                            <span className="text-gray-600">{summary}</span>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {!loading && !error && total > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-4">
              <p className="text-sm text-gray-500">
                Showing {(page - 1) * pageSize + 1}–
                {Math.min(page * pageSize, total)} of {total} results
              </p>

              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-sm text-gray-600">
                  Rows per page

                  <select
                    className="input w-auto"
                    value={pageSize}
                    onChange={(event) =>
                      handlePageSizeChange(
                        Number(event.target.value) as PageSize,
                      )
                    }
                    aria-label="Rows per page"
                  >
                    {PAGE_SIZE_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => handlePageChange(page - 1)}
                  disabled={loading || page <= 1}
                  aria-label="Previous page"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </Button>

                <span className="text-sm text-gray-600">
                  Page {page} of {totalPages}
                </span>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => handlePageChange(page + 1)}
                  disabled={loading || page >= totalPages}
                  aria-label="Next page"
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
