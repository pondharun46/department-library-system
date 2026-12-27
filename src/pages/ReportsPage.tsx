import { BulkReportImporter } from '@/components/reports/BulkReportImportModal';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';

import {
  Copy,
  Download,
  Eye,
  FileText,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  Card,
  CardBody,
  CardHeader,
} from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Spinner } from '@/components/ui/Spinner';
import { TableSkeleton } from '@/components/ui/TableSkeleton';

import { useAuth } from '@/hooks/useAuth';
import { useAccessibleModal } from '@/hooks/useAccessibleModal';
import { useToast } from '@/components/ui/Toast';

import {
  createReport,
  deleteReport,
  deleteReportFile,
  getReportFiles,
  getReportPdfUrl,
  getReports,
  replaceReportFile,
  updateReport,
  uploadReportFile,
  type ReportFile,
} from '@/services/reports';

import type { Report } from '@/types';

/* -------------------------------------------------------------------------- */
/* TYPES                                                                      */
/* -------------------------------------------------------------------------- */

type ReportForm = {
  report_code: string;
  batch: string;
  register_number: string;
  student_name: string;
  project_title: string;
  supervisor_name: string;
  report_date: string;
  project_type: 'Internal' | 'External';
  status: 'Planned' | 'In Progress' | 'Completed';
};

const emptyForm: ReportForm = {
  report_code: '',
  batch: '',
  register_number: '',
  student_name: '',
  project_title: '',
  supervisor_name: '',
  report_date: '',
  project_type: 'Internal',
  status: 'Planned',
};

/* -------------------------------------------------------------------------- */
/* MAIN PAGE                                                                  */
/* -------------------------------------------------------------------------- */

export function ReportsPage() {
  const { profile } = useAuth();
  const toast = useToast();

  const [reports, setReports] = useState<Report[]>([]);

  const [reportFiles, setReportFiles] = useState<
    Record<string, ReportFile[]>
  >({});

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [showEditor, setShowEditor] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  const [editingReport, setEditingReport] =
    useState<Report | null>(null);

  const [viewingReport, setViewingReport] =
    useState<Report | null>(null);

  const [form, setForm] = useState<ReportForm>(emptyForm);

  // Derive unique types and statuses for filter dropdowns
  const projectTypes = useMemo(() => Array.from(new Set(reports.map(r => r.project_type))), [reports]);
  const statuses = useMemo(() => Array.from(new Set(reports.map(r => r.status))), [reports]);

  const [openingFileId, setOpeningFileId] =
    useState<string | null>(null);

  const [deletingFileId, setDeletingFileId] =
    useState<string | null>(null);

  const [deletingReportId, setDeletingReportId] =
    useState<string | null>(null);

  const [showBulkImport, setShowBulkImport] = useState(false);

  const [replacingFileId, setReplacingFileId] =
    useState<string | null>(null);

  const [uploadingFileReportId, setUploadingFileReportId] =
    useState<string | null>(null);

  const [formError, setFormError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const reportsScrollRef = useRef<HTMLDivElement>(null);
  const dragStartX = useRef(0);
  const dragStartScrollLeft = useRef(0);
  const dragHasDragged = useRef(false);
  const isDragging = useRef(false);

  const endDrag = (el: HTMLElement) => {
    isDragging.current = false;
    dragHasDragged.current = false;
    el.classList.remove('cursor-grabbing', 'select-none');
  };

  const handleMouseDown = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }

    const target = event.target as HTMLElement | null;

    if (
      target &&
      target.closest(
        'button, a, input, select, textarea, [role="button"], [data-no-drag]',
      )
    ) {
      return;
    }

    const el = event.currentTarget as HTMLElement;

    isDragging.current = true;
    dragStartX.current = event.clientX;
    dragStartScrollLeft.current = el.scrollLeft;
    dragHasDragged.current = false;

    el.classList.remove('cursor-grab');
    el.classList.add('cursor-grabbing', 'select-none');
  };

  const editorDialogRef = useAccessibleModal(
    showEditor,
    () => {
      if (!saving) closeEditor();
    },
  );
  const detailsDialogRef = useAccessibleModal(
    showDetails,
    () => closeDetails(),
  );

  const canManage = profile
    ? (profile.role === 'admin' ||
      profile.role === 'librarian' ||
      profile.role === 'staff' ||
      profile.role === 'hod' ||
      profile.role === 'faculty')
    : false;

  /* ------------------------------------------------------------------------ */
  /* LOAD REPORTS AND FILES                                                   */
  /* ------------------------------------------------------------------------ */

  const loadReports = useCallback(async () => {
    setLoading(true);

    try {
      const data = await getReports();

      const fileEntries = await Promise.all(
        data.map(async (report) => {
          const files = await getReportFiles(report.id);

          return [report.id, files] as const;
        }),
      );

      setReports(data);
      setReportFiles(Object.fromEntries(fileEntries));
    } catch (error) {
      console.error('Failed to load reports:', error);
      setFormError('Failed to load reports.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  /* ------------------------------------------------------------------------ */
  /* REPORTS TABLE SCROLL PANNING                                             */
  /* ------------------------------------------------------------------------ */

  useEffect(() => {
    const onMove = (moveEvent: MouseEvent) => {
      if (!isDragging.current) return;

      const el = reportsScrollRef.current;
      if (!el) return;

      const deltaX = moveEvent.clientX - dragStartX.current;

      if (!dragHasDragged.current && Math.abs(deltaX) <= 4) {
        return;
      }

      dragHasDragged.current = true;
      moveEvent.preventDefault();
      el.scrollLeft = dragStartScrollLeft.current - deltaX;
    };

    const onUp = () => {
      if (!isDragging.current) return;

      const el = reportsScrollRef.current;
      if (el) {
        endDrag(el);
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);

    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  /* ------------------------------------------------------------------------ */
  /* FILTER                                                                   */
  /* ------------------------------------------------------------------------ */

  const filteredReports = reports.filter((report) => {
    const query = search.trim().toLowerCase();

    // Query filter
    if (query && !(
      report.report_code.toLowerCase().includes(query) ||
      report.batch.toLowerCase().includes(query) ||
      report.register_number.toLowerCase().includes(query) ||
      report.student_name.toLowerCase().includes(query) ||
      report.project_title.toLowerCase().includes(query) ||
      report.supervisor_name.toLowerCase().includes(query)
    )) {
      return false;
    }

    // Type filter
    if (typeFilter !== 'all' && report.project_type !== typeFilter) {
      return false;
    }

    // Status filter
    if (statusFilter !== 'all' && report.status !== statusFilter) {
      return false;
    }

    return true;
  });

  /* ------------------------------------------------------------------------ */
  /* FORM HELPERS                                                             */
  /* ------------------------------------------------------------------------ */

  function setField<K extends keyof ReportForm>(
    name: K,
    value: ReportForm[K],
  ) {
    setForm((current) => ({
      ...current,
      [name]: value,
    }));
  }

  function getNextReportCode(): string {
    const highestNumber = reports.reduce(
      (highest, report) => {
        const match = report.report_code
          .trim()
          .toUpperCase()
          .match(/^CBR(\d+)$/);

        if (!match) {
          return highest;
  }

/* -------------------------------------------------------------------------- */
/* BULK REPORT IMPORTER                                                       */
/* -------------------------------------------------------------------------- */

        const number = Number(match[1]);

        return Number.isFinite(number)
          ? Math.max(highest, number)
          : highest;
      },
      0,
    );

    return `CBR${String(highestNumber + 1).padStart(3, '0')}`;
  }

  function openCreate() {
    setEditingReport(null);

    setForm({
      ...emptyForm,
      report_code: getNextReportCode(),
    });

    setFormError('');
    setSuccessMessage('');
    setShowEditor(true);
  }

  function openEdit(report: Report) {
    setEditingReport(report);

    setForm({
      report_code: report.report_code,
      batch: report.batch,
      register_number: report.register_number,
      student_name: report.student_name,
      project_title: report.project_title,
      supervisor_name: report.supervisor_name,
      report_date: report.report_date,
      project_type: report.project_type,
      status: report.status,
    });

    setFormError('');
    setSuccessMessage('');
    setShowEditor(true);
  }

  function closeEditor() {
    setShowEditor(false);
    setEditingReport(null);
    setForm(emptyForm);
  }

  function closeDetails() {
    setShowDetails(false);
    setViewingReport(null);
  }

  const copyReportId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      toast.success(`Copied ID: ${id}`);
    } catch {
      toast.error(`Failed to copy ID: ${id}`);
    }
  };

  function openDetails(report: Report) {
    setViewingReport(report);
    setShowDetails(true);
  }

  /* ------------------------------------------------------------------------ */
  /* PDF ACTIONS                                                              */
  /* ------------------------------------------------------------------------ */

  async function handleOpenReportFile(
    file: ReportFile,
  ) {
    setOpeningFileId(file.id);
    setFormError('');

    try {
      const signedUrl = await getReportPdfUrl(
        file.file_path,
      );

      window.open(
        signedUrl,
        '_blank',
        'noopener,noreferrer',
      );
    } catch (error) {
      console.error('Failed to open report PDF:', error);
      setFormError('Failed to open the PDF attachment.');
    } finally {
      setOpeningFileId(null);
    }
  }

  async function handleDeleteReportFile(
    file: ReportFile,
  ) {
    if (!canManage) {
      return;
    }

    const confirmed = window.confirm(
      `Delete "${file.file_name}"? This cannot be undone.`,
    );

    if (!confirmed) {
      return;
    }

    setDeletingFileId(file.id);
    setFormError('');
    setSuccessMessage('');

    try {
      await deleteReportFile(
        file.id,
        file.file_path,
      );

      setSuccessMessage(
        'PDF deleted successfully.',
      );

      await loadReports();
    } catch (error) {
      console.error(
        'Failed to delete report PDF:',
        error,
      );

      setFormError(error instanceof Error
        ? error.message
        : 'Failed to delete the PDF attachment.');
      await loadReports();
    } finally {
      setDeletingFileId(null);
    }
  }

  async function handleReplaceReportFile(
    file: ReportFile,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    if (!canManage) {
      return;
    }

    const selectedFile =
      event.target.files?.[0] ?? null;

    event.target.value = '';

    if (!selectedFile) {
      return;
    }

    setReplacingFileId(file.id);
    setFormError('');
    setSuccessMessage('');

    try {
      await replaceReportFile(
        file.id,
        file.file_path,
        file.report_id,
        selectedFile,
      );

      setSuccessMessage(
        'PDF replaced successfully.',
      );

      await loadReports();
    } catch (error) {
      console.error(
        'Failed to replace report PDF:',
        error,
      );

      setFormError(
        error instanceof Error
          ? error.message
          : 'Failed to replace the PDF attachment.',
      );
      await loadReports();
    } finally {
      setReplacingFileId(null);
    }
  }

  async function handleUploadReportFile(
    report: Report,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    if (!canManage) {
      return;
    }

    const selectedFile =
      event.target.files?.[0] ?? null;

    event.target.value = '';

    if (!selectedFile) {
      return;
    }

    setUploadingFileReportId(report.id);
    setFormError('');
    setSuccessMessage('');

    try {
      await uploadReportFile(
        report.id,
        selectedFile,
      );

      setSuccessMessage(
        'PDF uploaded successfully.',
      );

      await loadReports();
    } catch (error) {
      console.error(
        'Failed to upload report PDF:',
        error,
      );

      setFormError(
        error instanceof Error
          ? error.message
          : 'Failed to upload the PDF attachment.',
      );
    } finally {
      setUploadingFileReportId(null);
    }
  }

  /* ------------------------------------------------------------------------ */
  /* SUBMIT                                                                   */
  /* ------------------------------------------------------------------------ */

  async function submit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    setFormError('');
    setSuccessMessage('');

    const reportCode =
      form.report_code.trim().toUpperCase();

    const batch = form.batch.trim();

    const registerNumber =
      form.register_number.trim();

    const studentName =
      form.student_name.trim();

    const projectTitle =
      form.project_title.trim();

    const supervisorName =
      form.supervisor_name.trim();

    if (!reportCode) {
      setFormError('Report ID is required.');
      return;
    }

    if (!batch) {
      setFormError('Batch is required.');
      return;
    }

    if (!registerNumber) {
      setFormError('Register Number is required.');
      return;
    }

    if (!studentName) {
      setFormError('Student Name is required.');
      return;
    }

    if (!projectTitle) {
      setFormError('Project Title is required.');
      return;
    }

    if (!supervisorName) {
      setFormError('Supervisor Name is required.');
      return;
    }

    if (!form.report_date) {
      setFormError('Date is required.');
      return;
    }

    setSaving(true);

    try {
      const payload = {
        report_code: reportCode,
        batch,
        register_number: registerNumber,
        student_name: studentName,
        project_title: projectTitle,
        supervisor_name: supervisorName,
        report_date: form.report_date,
        project_type: form.project_type,
        status: form.status,
      };

      if (editingReport) {
        const updatedReport = await updateReport(
          editingReport.id,
          payload,
        );

        setViewingReport(updatedReport);

        setSuccessMessage(
          'Report updated successfully.',
        );
      } else {
        await createReport({
          ...payload,
          file_path: null,
          file_name: null,
          file_size: null,
          file_type: null,
        });

        setSuccessMessage(
          'Report added successfully.',
        );
      }

      closeEditor();
      await loadReports();
    } catch (error: unknown) {
      console.error(
        'Failed to save report:',
        error,
      );

      const errorDetails =
        typeof error === 'object' && error !== null
          ? error as { code?: unknown; message?: unknown }
          : {};
      const errorMessage =
        typeof errorDetails.message === 'string'
          ? errorDetails.message
          : '';

      if (
        errorDetails.code === '23505' ||
        errorMessage.toLowerCase().includes('duplicate')
      ) {
        setFormError(
          'This Report ID is already in use. Enter a different Report ID.',
        );
      } else {
        setFormError(
          errorMessage ||
            'Failed to save the report.',
        );
      }
    } finally {
      setSaving(false);
    }
  }

  /* ------------------------------------------------------------------------ */
  /* DELETE REPORT                                                            */
  /* ------------------------------------------------------------------------ */

  async function handleDelete(report: Report) {
    if (!canManage) {
      return;
    }

    const confirmed = window.confirm(
      `Delete "${report.report_code}"? This cannot be undone.`,
    );

    if (!confirmed) {
      return;
    }

    let removedAttachmentCount = 0;
    setDeletingReportId(report.id);

    try {
      setFormError('');
      setSuccessMessage('');

      const files = reportFiles[report.id] ?? [];

      for (const file of files) {
        await deleteReportFile(file.id, file.file_path);
        removedAttachmentCount += 1;
      }

      await deleteReport(report.id);

      setSuccessMessage(
        'Report deleted successfully.',
      );

      await loadReports();
    } catch (error) {
      console.error(
        'Failed to delete report:',
        error,
      );

      const detail = error instanceof Error
        ? error.message
        : 'The report could not be deleted.';
      const removedNotice = removedAttachmentCount > 0
        ? `${removedAttachmentCount} attachment${removedAttachmentCount === 1 ? ' was' : 's were'} removed before the report deletion stopped. `
        : '';
      setFormError(`${removedNotice}${detail}`);
      await loadReports();
    } finally {
      setDeletingReportId(null);
    }
  }

  /* ------------------------------------------------------------------------ */
  /* BADGES                                                                   */
  /* ------------------------------------------------------------------------ */

  function statusTone(
    status: Report['status'],
  ) {
    switch (status) {
      case 'Completed':
        return 'success';

      case 'In Progress':
        return 'warning';

      default:
        return 'neutral';
    }
  }

  function projectTypeTone(
    type: Report['project_type'],
  ) {
    return type === 'Internal'
      ? 'accent'
      : 'neutral';
  }

  /* ------------------------------------------------------------------------ */
  /* PAGE                                                                     */
  /* ------------------------------------------------------------------------ */

  return (
    <div className="space-y-6">
      {/* HEADER */}

      <div className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink-primary sm:text-3xl">
            Reports
          </h1>

          <p className="mt-1 text-sm text-ink-secondary">
            Manage student project reports.
          </p>
        </div>

        {canManage && (
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setShowBulkImport(true)}>
              <Upload className="mr-2 h-4 w-4" />
              Import reports
            </Button>
            <Button onClick={openCreate}>
              <Plus className="mr-2 h-4 w-4" />
              Add report
            </Button>
          </div>
        )}
      </div>

      {/* BULK IMPORT MODAL */}
      {showBulkImport && (
        <BulkReportImporter
          onClose={() => setShowBulkImport(false)}
          onImported={async () => {
            setShowBulkImport(false);
            await loadReports();
            setSuccessMessage('Reports imported successfully.');
          }}
        />
      )}


      {/* SUCCESS MESSAGE */}

      {successMessage && (
        <div className="flex items-center justify-between rounded-lg border border-status-available-text/25 bg-status-available-bg px-4 py-3 text-sm text-status-available-text">
          <span>{successMessage}</span>

          <button
            type="button"
            onClick={() => setSuccessMessage('')}
            className="rounded-md p-1 hover:bg-status-available-bg/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ERROR MESSAGE */}

      {formError && !showEditor && (
        <div className="flex items-center justify-between rounded-lg border border-status-overdue-text/25 bg-status-overdue-bg px-4 py-3 text-sm text-status-overdue-text">
          <span>{formError}</span>

          <button
            type="button"
            onClick={() => setFormError('')}
            className="rounded-md p-1 hover:bg-status-overdue-bg/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* SEARCH */}

      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_11rem_11rem_auto]">
            <input
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
              placeholder="Search report ID, register number, student, project..."
              className="input"
            />

            <select
              className="input"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
              aria-label="Filter by project type"
            >
              <option value="all">All types</option>
              {projectTypes.map(type => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>

            <select
              className="input"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              aria-label="Filter by status"
            >
              <option value="all">All statuses</option>
              {statuses.map(status => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>

            <Button
              variant="secondary"
              onClick={() => {
                setSearch('');
                setTypeFilter('all');
                setStatusFilter('all');
                void loadReports();
              }}
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>

      {/* REPORT TABLE */}

      <Card>
        <CardHeader
          title="Project Reports"
          subtitle={`${filteredReports.length} report${
            filteredReports.length === 1 ? '' : 's'
          } found`}
        />

        <CardBody className="p-0">
          {loading ? (
            <TableSkeleton rows={6} columns={11} />
          ) : filteredReports.length === 0 ? (
            <EmptyState
              title="No reports found"
              description={
                search
                  ? 'Try a different search.'
                  : 'Add your first project report.'
              }
            />
          ) : (
            <div
              ref={reportsScrollRef}
              onMouseDown={handleMouseDown}
              onMouseLeave={(event) => {
                if (isDragging.current) {
                  endDrag(event.currentTarget);
                }
              }}
              className="overflow-x-auto cursor-grab"
            >
              <table className="w-full min-w-[1900px] text-left text-sm">
                <thead className="sticky top-0 z-10 border-y border-line bg-surface-workspace text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                  <tr className="text-left">
                    <th className="px-4 py-3 font-medium">
                      S. No
                    </th>

                    <th className="px-4 py-3 font-medium">
                      Report ID
                    </th>

                    <th className="px-4 py-3 font-medium">
                      Register Number
                    </th>

                    <th className="px-4 py-3 font-medium">
                      Student Name
                    </th>

                    <th className="px-4 py-3 font-medium">
                      Project Title
                    </th>

                    <th className="px-4 py-3 font-medium">
                      Supervisor
                    </th>

                    <th className="px-4 py-3 font-medium">
                      Date
                    </th>

                    <th className="px-4 py-3 font-medium">
                      Batch
                    </th>

                    <th className="px-4 py-3 font-medium">
                      Type
                    </th>

                    <th className="px-4 py-3 font-medium">
                      Status
                    </th>

                    <th className="px-4 py-3 font-medium">
                      PDF Attachments
                    </th>

                    <th className="px-4 py-3 text-right font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {filteredReports.map((report, index) => {
                    const files =
                      reportFiles[report.id] ?? [];

                    return (
                      <tr
                        key={report.id}
                        className="group border-b border-line transition-surface last:border-0 hover:bg-surface-card"
                      >
                        <td className="tabular-data px-4 py-4 text-ink-secondary">
                          {index + 1}
                        </td>

                        <td className="tabular-data px-4 py-4 font-mono text-xs font-semibold text-brand-primary">
                          {report.report_code}
                        </td>

                        <td className="tabular-data px-4 py-4 text-ink-secondary">
                          {report.register_number}
                        </td>

                        <td className="px-4 py-4">
                          {report.student_name}
                        </td>

                        <td className="max-w-[250px] px-4 py-4">
                          <div className="truncate">
                            {report.project_title}
                          </div>
                        </td>

                        <td className="px-4 py-4">
                          {report.supervisor_name}
                        </td>

                        <td className="tabular-data px-4 py-4">
                          {report.report_date}
                        </td>

                        <td className="px-4 py-4">
                          {report.batch}
                        </td>

                        <td className="px-4 py-4">
                          <Badge
                            tone={projectTypeTone(
                              report.project_type,
                            )}
                          >
                            {report.project_type}
                          </Badge>
                        </td>

                        <td className="px-4 py-4">
                          <Badge
                            tone={statusTone(
                              report.status,
                            )}
                          >
                            {report.status}
                          </Badge>
                        </td>

                        {/* MULTIPLE PDF FILES */}

                        <td className="px-4 py-4">
                          <div className="min-w-[320px] space-y-2">
                            {files.length === 0 ? (
                              <span className="text-xs text-ink-muted">
                                No PDF attachments
                              </span>
                            ) : (
                              files.map((file, fileIndex) => (
                                <div
                                  key={file.id}
                                  className="rounded-lg border border-line bg-surface-bone p-2"
                                >
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleOpenReportFile(
                                          file,
                                        )
                                      }
                                      disabled={
                                        openingFileId ===
                                        file.id
                                      }
                                      title={file.file_name}
                                      className="min-w-0 flex-1 truncate text-left text-brand-primary hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                      {openingFileId ===
                                      file.id
                                        ? 'Opening...'
                                        : `${fileIndex + 1}. ${file.file_name}`}
                                    </button>

                                    {canManage && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleDeleteReportFile(
                                            file,
                                          )
                                        }
                                        disabled={
                                          deletingFileId ===
                                          file.id
                                        }
                                        title="Delete PDF"
                                        className="min-h-[44px] min-w-[44px] rounded-md p-1 text-status-overdue-text hover:bg-status-overdue-bg/40 disabled:cursor-not-allowed disabled:opacity-50"
                                      >
                                        {deletingFileId ===
                                        file.id ? (
                                          <Spinner label="Deleting…" />
                                        ) : (
                                          <Trash2 className="h-4 w-4" />
                                        )}
                                      </button>
                                    )}
                                  </div>

                                  {canManage && (
                                    <label className="mt-1 inline-block cursor-pointer text-xs font-medium text-ink-secondary hover:text-brand-primary">
                                      {replacingFileId ===
                                      file.id
                                        ? 'Replacing...'
                                        : 'Replace PDF'}

                                      <input
                                        type="file"
                                        accept="application/pdf,.pdf"
                                        className="hidden"
                                        disabled={
                                          replacingFileId ===
                                          file.id
                                        }
                                        onChange={(event) =>
                                          void handleReplaceReportFile(
                                            file,
                                            event,
                                          )
                                        }
                                      />
                                    </label>
                                  )}
                                </div>
                              ))
                            )}

                            {canManage && (
                              <label className="min-h-[44px] inline-block cursor-pointer rounded-md border border-line px-2 py-1 text-xs font-medium text-ink-primary hover:bg-surface-bone">
                                {uploadingFileReportId ===
                                report.id
                                  ? 'Uploading...'
                                  : 'Add PDF'}

                                <input
                                  type="file"
                                  accept="application/pdf,.pdf"
                                  className="hidden"
                                  disabled={
                                    uploadingFileReportId ===
                                    report.id
                                  }
                                  onChange={(event) =>
                                    void handleUploadReportFile(
                                      report,
                                      event,
                                    )
                                  }
                                />
                              </label>
                            )}
                          </div>
                        </td>

                        {/* ACTIONS */}

                        <td className="px-4 py-4">
                          <div className="flex justify-end gap-1 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 transition-opacity duration-150">
                            <button
                              type="button"
                              title="View"
                              aria-label="View"
                              onClick={(event) => {
                                event.stopPropagation();
                                openDetails(report);
                              }}
                              className="min-h-[44px] min-w-[44px] rounded-md p-2 text-ink-secondary hover:bg-surface-bone hover:text-ink-primary"
                            >
                              <Eye className="h-4 w-4" />
                            </button>

                            {canManage && (
                              <>
                                <button
                                  type="button"
                                  title="Edit"
                                  aria-label="Edit"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    openEdit(report);
                                  }}
                                  className="min-h-[44px] min-w-[44px] rounded-md p-2 text-ink-secondary hover:bg-surface-bone hover:text-ink-primary"
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>

                                <button
                                  type="button"
                                  title="Copy ID"
                                  aria-label="Copy ID"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    void copyReportId(report.report_code);
                                  }}
                                  className="min-h-[44px] min-w-[44px] rounded-md p-2 text-ink-secondary hover:bg-surface-bone hover:text-ink-primary"
                                >
                                  <Copy className="h-4 w-4" />
                                </button>

                                <button
                                  type="button"
                                  title="Delete"
                                  aria-label={`Delete report ${report.report_code}`}
                                  disabled={deletingReportId === report.id}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    void handleDelete(report);
                                  }}
                                  className="min-h-[44px] min-w-[44px] rounded-md p-2 text-status-overdue-text hover:bg-status-overdue-bg/40 hover:text-status-overdue-text disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {deletingReportId === report.id
                                    ? <Spinner label="Deleting report…" />
                                    : <Trash2 className="h-4 w-4" />}
                                </button>
                              </>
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

      {/* ADD / EDIT MODAL */}

      {showEditor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            ref={editorDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-editor-dialog-title"
            tabIndex={-1}
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 id="report-editor-dialog-title" className="text-xl font-semibold text-slate-900">
                  {editingReport
                    ? 'Edit report'
                    : 'Add report'}
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  Fields marked with * are required.
                </p>
              </div>

              <button
                type="button"
                onClick={closeEditor}
                disabled={saving}
                aria-label="Close report editor"
                className="min-h-[44px] min-w-[44px] rounded-md p-2 text-ink-secondary hover:bg-surface-bone"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={submit}
              className="space-y-5 p-6"
            >
              {formError && (
                <div className="rounded-lg border border-status-overdue-text/25 bg-status-overdue-bg px-4 py-3 text-sm text-status-overdue-text">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                {/* REPORT ID */}

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Report ID{' '}
                    <span className="text-red-500">*</span>
                  </label>

                  <input
                    value={form.report_code}
                    onChange={(event) =>
                      setField(
                        'report_code',
                        event.target.value,
                      )
                    }
                    placeholder="CBR001"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-slate-500"
                  />

                  <p className="mt-1 text-xs text-slate-500">
                    Example: CBR001
                  </p>
                </div>

                {/* BATCH */}

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Batch{' '}
                    <span className="text-red-500">*</span>
                  </label>

                  <input
                    value={form.batch}
                    onChange={(event) =>
                      setField(
                        'batch',
                        event.target.value,
                      )
                    }
                    placeholder="2022-2023"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-slate-500"
                  />
                </div>

                {/* REGISTER NUMBER */}

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Register Number{' '}
                    <span className="text-red-500">*</span>
                  </label>

                  <input
                    value={form.register_number}
                    onChange={(event) =>
                      setField(
                        'register_number',
                        event.target.value,
                      )
                    }
                    placeholder="Register number"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-slate-500"
                  />
                </div>

                {/* STUDENT NAME */}

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Name of the student(s){' '}
                    <span className="text-red-500">*</span>
                  </label>

                  <input
                    value={form.student_name}
                    onChange={(event) =>
                      setField(
                        'student_name',
                        event.target.value,
                      )
                    }
                    placeholder="Student name"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-slate-500"
                  />
                </div>

                {/* PROJECT TITLE */}

                <div className="md:col-span-2">
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Title of the Project{' '}
                    <span className="text-red-500">*</span>
                  </label>

                  <input
                    value={form.project_title}
                    onChange={(event) =>
                      setField(
                        'project_title',
                        event.target.value,
                      )
                    }
                    placeholder="Project title"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-slate-500"
                  />
                </div>

                {/* SUPERVISOR */}

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Name of the Supervisor{' '}
                    <span className="text-red-500">*</span>
                  </label>

                  <input
                    value={form.supervisor_name}
                    onChange={(event) =>
                      setField(
                        'supervisor_name',
                        event.target.value,
                      )
                    }
                    placeholder="Supervisor name"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-slate-500"
                  />
                </div>

                {/* DATE */}

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Date{' '}
                    <span className="text-red-500">*</span>
                  </label>

                  <input
                    type="date"
                    value={form.report_date}
                    onChange={(event) =>
                      setField(
                        'report_date',
                        event.target.value,
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-slate-500"
                  />
                </div>

                {/* PROJECT TYPE */}

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Project Type
                  </label>

                  <select
                    value={form.project_type}
                    onChange={(event) =>
                      setField(
                        'project_type',
                        event.target.value as
                          | 'Internal'
                          | 'External',
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-slate-500"
                  >
                    <option value="Internal">
                      Internal
                    </option>

                    <option value="External">
                      External
                    </option>
                  </select>
                </div>

                {/* STATUS */}

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Status
                  </label>

                  <select
                    value={form.status}
                    onChange={(event) =>
                      setField(
                        'status',
                        event.target.value as
                          | 'Planned'
                          | 'In Progress'
                          | 'Completed',
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-slate-500"
                  >
                    <option value="Planned">
                      Planned
                    </option>

                    <option value="In Progress">
                      In Progress
                    </option>

                    <option value="Completed">
                      Completed
                    </option>
                  </select>
                </div>

                {/* PDF INFORMATION */}

                <div className="rounded-lg border border-status-available-text/25 bg-status-available-bg p-4 md:col-span-2">
                  <div className="flex items-start gap-3">
                    <FileText className="mt-0.5 h-5 w-5 shrink-0 text-status-available-text" />

                    <div>
                      <h3 className="text-sm font-semibold text-brand-primary">
                        PDF Attachments
                      </h3>

                      <p className="mt-1 text-sm text-ink-secondary">
                        Save the report first. After saving,
                        you can upload multiple PDFs from the
                        PDF Attachments column in the report
                        table.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* BUTTONS */}

              <div className="flex justify-end gap-3 border-t border-slate-200 pt-5">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={closeEditor}
                  disabled={saving}
                >
                  Cancel
                </Button>

                <Button
                  type="submit"
                  disabled={saving}
                >
                  {saving
                    ? 'Saving…'
                    : editingReport
                      ? 'Update report'
                      : 'Add report'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DETAILS MODAL */}

      {showDetails && viewingReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            ref={detailsDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-details-dialog-title"
            tabIndex={-1}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 id="report-details-dialog-title" className="text-xl font-semibold text-slate-900">
                  {viewingReport.project_title}
                </h2>

                <p className="text-sm text-slate-500">
                  {viewingReport.report_code}
                </p>
              </div>

              <button
                type="button"
                onClick={closeDetails}
                aria-label="Close report details"
                className="min-h-[44px] min-w-[44px] rounded-md p-2 text-ink-secondary hover:bg-surface-bone"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 px-6 py-6 md:grid-cols-2">
              <div>
                <p className="text-xs font-medium uppercase text-slate-400">
                  S. No
                </p>

                <p className="mt-1 text-sm text-slate-800">
                  {viewingReport.serial_number}
                </p>
              </div>

              <div>
                <p className="text-xs font-medium uppercase text-slate-400">
                  Report ID
                </p>

                <p className="mt-1 text-sm text-slate-800">
                  {viewingReport.report_code}
                </p>
              </div>

              <div>
                <p className="text-xs font-medium uppercase text-slate-400">
                  Register Number
                </p>

                <p className="mt-1 text-sm text-slate-800">
                  {viewingReport.register_number}
                </p>
              </div>

              <div>
                <p className="text-xs font-medium uppercase text-slate-400">
                  Student
                </p>

                <p className="mt-1 text-sm text-slate-800">
                  {viewingReport.student_name}
                </p>
              </div>

              <div className="md:col-span-2">
                <p className="text-xs font-medium uppercase text-slate-400">
                  Project Title
                </p>

                <p className="mt-1 text-sm text-slate-800">
                  {viewingReport.project_title}
                </p>
              </div>

              <div>
                <p className="text-xs font-medium uppercase text-slate-400">
                  Supervisor
                </p>

                <p className="mt-1 text-sm text-slate-800">
                  {viewingReport.supervisor_name}
                </p>
              </div>

              <div>
                <p className="text-xs font-medium uppercase text-slate-400">
                  Date
                </p>

                <p className="mt-1 text-sm text-slate-800">
                  {viewingReport.report_date}
                </p>
              </div>

              <div>
                <p className="text-xs font-medium uppercase text-slate-400">
                  Batch
                </p>

                <p className="mt-1 text-sm text-slate-800">
                  {viewingReport.batch}
                </p>
              </div>

              <div>
                <p className="text-xs font-medium uppercase text-slate-400">
                  Project Type
                </p>

                <div className="mt-1">
                  <Badge
                    tone={projectTypeTone(
                      viewingReport.project_type,
                    )}
                  >
                    {viewingReport.project_type}
                  </Badge>
                </div>
              </div>

              <div>
                <p className="text-xs font-medium uppercase text-slate-400">
                  Status
                </p>

                <div className="mt-1">
                  <Badge
                    tone={statusTone(
                      viewingReport.status,
                    )}
                  >
                    {viewingReport.status}
                  </Badge>
                </div>
              </div>

              {/* DETAILS PDF LIST */}

              <div className="md:col-span-2">
                <p className="text-xs font-medium uppercase text-slate-400">
                  PDF Attachments
                </p>

                <div className="mt-2 space-y-2">
                  {(reportFiles[viewingReport.id] ?? []).length ===
                  0 ? (
                    <p className="text-sm text-slate-500">
                      No PDF attachments.
                    </p>
                  ) : (
                    (reportFiles[viewingReport.id] ?? []).map(
                      (file, index) => (
                        <div
                          key={file.id}
                          className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              void handleOpenReportFile(
                                file,
                              )
                            }
                            disabled={
                              openingFileId === file.id
                            }
                            className="min-w-0 flex-1 truncate text-left text-brand-primary hover:underline disabled:opacity-50"
                          >
                            {openingFileId === file.id
                              ? 'Opening...'
                              : `${index + 1}. ${file.file_name}`}
                          </button>

                          <Download className="h-4 w-4 shrink-0 text-slate-500" />
                        </div>
                      ),
                    )
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-200 px-6 py-4">
              <Button
                onClick={closeDetails}
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
      </div>
    );
}
