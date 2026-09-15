import { useEffect, useState } from 'react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/ui/EmptyState';
import { getAuditLogs, type AuditLog } from '@/services/auditLogs';
import { ClipboardList, AlertCircle } from 'lucide-react';

export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadAuditLogs() {
    try {
      setLoading(true);
      setError(null);

      const data = await getAuditLogs();
      setLogs(data);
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
    loadAuditLogs();
  }, []);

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

      <Card>
        <CardHeader title={`Audit Logs${logs.length > 0 ? ` (${logs.length})` : ''}`} />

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
              title="No audit logs"
              description="There are currently no audit activities to display."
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
        </CardBody>
      </Card>
    </div>
  );
}