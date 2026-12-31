import { useRef, useState, type ChangeEvent } from 'react';
import { Download, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import {
  importReports,
  parseReportImportCsv,
  validateReportImportRows,
  downloadReportImportTemplate,
  type ReportImportRowInput,
  type ReportImportPreviewRow,
  type BulkReportImportResult,
} from '@/services/reports';

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-2xl rounded-xl bg-white p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose}><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Feedback({ tone, message, onDismiss }: { tone: 'error' | 'success'; message: string; onDismiss: () => void }) {
  return (
    <div className={`flex items-center justify-between rounded-lg p-4 ${tone === 'error' ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>
      {message}
      <button onClick={onDismiss}><X className="h-4 w-4" /></button>
    </div>
  );
}

export function BulkReportImporter({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: () => Promise<void>;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<ReportImportRowInput[]>([]);
  const [, setPreviewRows] = useState<ReportImportPreviewRow[]>([]);
  const [formError, setFormError] = useState('');
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<BulkReportImportResult | null>(null);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseReportImportCsv(text);
      setRows(parsed);
      setPreviewRows(validateReportImportRows(parsed));
      setResult(null);
      setFormError('');
    } catch {
      setFormError('Failed to parse CSV.');
    }
  }

  async function handleImport() {
    setImporting(true);
    setFormError('');
    setResult(null);
    try {
      const importResult = await importReports(rows);
      setResult(importResult);
      await onImported();
    } catch (cause) {
      setFormError(
        cause instanceof Error ? cause.message : 'Failed to import.',
      );
    } finally {
      setImporting(false);
    }
  }

  return (
    <Modal title="Bulk report import" onClose={onClose}>
      <div className="space-y-4 p-5">
        <p className="text-sm text-slate-500">
          Upload a CSV to bulk import reports.
        </p>
        {formError && <Feedback tone="error" message={formError} onDismiss={() => setFormError('')} />}
        <div className="flex gap-2">
          <Button variant="secondary" onClick={downloadReportImportTemplate}>
            <Download className="mr-2 h-4 w-4" /> Download template
          </Button>
          <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
            <Upload className="mr-2 h-4 w-4" /> Choose CSV
          </Button>
          <input ref={fileInputRef} type="file" accept=".csv" className="hidden" onChange={handleFileChange} aria-label="Upload report import CSV" />
        </div>
        <Button onClick={handleImport} disabled={importing || rows.length === 0}>
          {importing ? 'Importing...' : `Import ${rows.length} reports`}
        </Button>
        {result && result.failureCount > 0 && (
          <div className="max-h-64 overflow-y-auto rounded-lg border border-gray-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-4 py-2">Row</th>
                  <th className="px-4 py-2">Report ID</th>
                  <th className="px-4 py-2">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {result.results
                  .filter((r) => r.error)
                  .map((r) => (
                    <tr key={r.rowNumber}>
                      <td className="px-4 py-2 font-mono text-gray-500">
                        {r.rowNumber}
                      </td>
                      <td className="px-4 py-2 text-gray-600">
                        {r.reportCode ?? '—'}
                      </td>
                      <td className="px-4 py-2 text-error-700">
                        {r.error}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}
