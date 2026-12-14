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
                    <th className="px-4 py-3">Details</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100">
                  {logs.map((log) => (
                    <tr key={log.id} className="text-sm text-gray-700">
                      <td className="whitespace-nowrap px-4 py-3">
                        {new Date(log.created_at).toLocaleString()}
                      </td>

                      <td className="px-4 py-3 font-medium text-gray-900">
                        {log.action}
                      </td>

                      <td className="px-4 py-3">
                        {log.entity_type || '—'}
                      </td>

                      <td className="px-4 py-3">
                        {log.entity_id || '—'}
                      </td>

                      <td className="max-w-md px-4 py-3">
                        {log.details ? (
                          <pre className="whitespace-pre-wrap break-words text-xs text-gray-600">
                            {JSON.stringify(log.details, null, 2)}
                          </pre>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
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