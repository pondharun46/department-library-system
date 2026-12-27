import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';

import {
  Plus,
  Search,
  Pencil,
  Trash2,
  ExternalLink,
} from 'lucide-react';

import { Button } from '@/components/ui/Button';

import {
  getLabManuals,
  getMasterRecordPdfs,
  getStudentRecordPdfs,
  createLabManual,
  updateLabManual,
  deleteLabManual,
  uploadLabManualPdf,
  deleteLabManualPdf,
  deleteLabManualPdfAndClearMetadata,
  getLabManualPdfUrl,
  uploadMasterRecordPdf,
  uploadStudentRecordPdf,
  getLabManualRecordPdfUrl,
  deleteMasterRecordPdf,
  deleteStudentRecordPdf,
  type LabManual,
  type LabManualMasterRecord,
  type LabManualStudentRecord,
  type LabManualWriteInput,
} from '@/services/labManuals';

import { useAuth } from '@/hooks/useAuth';
import { canManageBooks } from '@/lib/permissions';

const initialForm: LabManualWriteInput = {
  sem: '',
  subject_code: '',
  title: '',
  regulation: '',
  batch: '',
  academic_year: '',
  faculty_in_charge: '',
  status: 'Planned',
};

export function LabManualPage() {
  const { profile } = useAuth();

  const [manuals, setManuals] = useState<LabManual[]>([]);

  const [masterRecordsByManualId, setMasterRecordsByManualId] =
    useState<Record<string, LabManualMasterRecord[]>>({});

  const [studentRecordsByManualId, setStudentRecordsByManualId] =
    useState<Record<string, LabManualStudentRecord[]>>({});

  const [form, setForm] = useState<LabManualWriteInput>(initialForm);

  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [uploadingPdfId, setUploadingPdfId] = useState<string | null>(
    null,
  );

  const [openingPdfId, setOpeningPdfId] = useState<string | null>(null);

  const [uploadingMasterRecord, setUploadingMasterRecord] = useState<
    string | null
  >(null);

  const [openingMasterRecord, setOpeningMasterRecord] = useState<
    string | null
  >(null);

  const [deletingMasterRecord, setDeletingMasterRecord] = useState<
    string | null
  >(null);

  const [uploadingStudentRecord, setUploadingStudentRecord] = useState<
    string | null
  >(null);

  const [openingStudentRecord, setOpeningStudentRecord] = useState<
    string | null
  >(null);

  const [deletingStudentRecord, setDeletingStudentRecord] = useState<
    string | null
  >(null);

  const [error, setError] = useState<string | null>(null);

  const labManualScrollRef = useRef<HTMLDivElement>(null);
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

  const canManage = profile
    ? canManageBooks(profile.role) || profile.role === 'staff' || profile.role === 'hod' || profile.role === 'faculty'
    : false;

  async function loadManuals() {
    try {
      setLoading(true);
      setError(null);

      const data = await getLabManuals();

      const recordEntries = await Promise.all(
        data.map(async (manual) => {
          const [masterRecords, studentRecords] = await Promise.all([
            getMasterRecordPdfs(manual.id),
            getStudentRecordPdfs(manual.id),
          ]);

          return {
            manualId: manual.id,
            masterRecords,
            studentRecords,
          };
        }),
      );

      setManuals(data);

      setMasterRecordsByManualId(
        Object.fromEntries(
          recordEntries.map((entry) => [
            entry.manualId,
            entry.masterRecords,
          ]),
        ),
      );

      setStudentRecordsByManualId(
        Object.fromEntries(
          recordEntries.map((entry) => [
            entry.manualId,
            entry.studentRecords,
          ]),
        ),
      );
    } catch (err) {
      console.error(err);

      setError(
        'Unable to load lab manuals. Please check the database connection.',
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadManuals();
  }, []);

  /* ------------------------------------------------------------------------ */
  /* LAB MANUAL TABLE SCROLL PANNING                                          */
  /* ------------------------------------------------------------------------ */

  useEffect(() => {
    const onMove = (moveEvent: MouseEvent) => {
      if (!isDragging.current) return;

      const el = labManualScrollRef.current;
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

      const el = labManualScrollRef.current;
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

  function updateField(
    field: keyof LabManualWriteInput,
    value: string,
  ) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function openAddForm() {
    if (!canManage) {
      return;
    }

    setEditingId(null);
    setForm(initialForm);
    setError(null);
    setShowForm(true);
  }

  function openEditForm(manual: LabManual) {
    if (!canManage) {
      return;
    }

    setEditingId(manual.id);

    setForm({
      sem: manual.sem,
      subject_code: manual.subject_code,
      title: manual.title,
      regulation: manual.regulation,
      batch: manual.batch,
      academic_year: manual.academic_year,
      faculty_in_charge: manual.faculty_in_charge,
      status: manual.status,
    });

    setError(null);
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(initialForm);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canManage) {
      return;
    }

    if (
      !form.sem.trim() ||
      !form.subject_code.trim() ||
      !form.title.trim() ||
      !form.regulation.trim() ||
      !form.batch.trim() ||
      !form.academic_year.trim() ||
      !form.faculty_in_charge.trim()
    ) {
      setError('Please fill all mandatory fields.');
      return;
    }

    try {
      setSaving(true);
      setError(null);

      if (editingId) {
        await updateLabManual(editingId, form);
      } else {
        await createLabManual(form);
      }

      closeForm();
      await loadManuals();
    } catch (err) {
      console.error(err);
      setError('Unable to save the lab manual. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  async function handlePdfUpload(
    manual: LabManual,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    if (!canManage) {
      return;
    }

    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file) {
      return;
    }

    let cleanupWarning = '';
    try {
      setUploadingPdfId(manual.id);
      setError(null);

      const previousFilePath = manual.file_path;
      const metadata = await uploadLabManualPdf(manual.id, file);

      if (
        previousFilePath &&
        previousFilePath !== metadata.file_path
      ) {
        try {
          await deleteLabManualPdf(previousFilePath);
        } catch (cleanupError) {
          const message = cleanupError instanceof Error
            ? cleanupError.message
            : String(cleanupError);
          cleanupWarning = `New PDF uploaded and active, but the previous PDF remains at "${previousFilePath}". ${message}`;
        }
      }

      await loadManuals();
      if (cleanupWarning) setError(cleanupWarning);
    } catch (err) {
      console.error(err);

      setError(
        cleanupWarning
          ? `${cleanupWarning} Refresh failed: ${err instanceof Error ? err.message : String(err)}`
          : err instanceof Error
            ? err.message
            : 'Unable to upload the PDF file.',
      );
    } finally {
      setUploadingPdfId(null);
    }
  }

  async function handleOpenPdf(manual: LabManual) {
    if (!manual.file_path) {
      return;
    }

    try {
      setOpeningPdfId(manual.id);
      setError(null);

      const signedUrl = await getLabManualPdfUrl(manual.file_path);

      window.open(signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      console.error(err);
      setError('Unable to open the PDF file.');
    } finally {
      setOpeningPdfId(null);
    }
  }

  async function handleDeletePdf(manual: LabManual) {
    if (!canManage || !manual.file_path) {
      return;
    }

    const confirmed = window.confirm(
      'Are you sure you want to delete this PDF file?',
    );

    if (!confirmed) {
      return;
    }

    try {
      setError(null);

      await deleteLabManualPdfAndClearMetadata(
        manual.id,
        manual.file_path,
      );
      await loadManuals();
    } catch (err) {
      console.error(err);
      await loadManuals();
      setError(err instanceof Error ? err.message : 'Unable to delete the PDF file.');
    }
  }

  async function handleMasterRecordUpload(
    manual: LabManual,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    if (!canManage) {
      return;
    }

    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file) {
      return;
    }

    try {
      setUploadingMasterRecord(manual.id);
      setError(null);

      await uploadMasterRecordPdf(manual.id, file);
      await loadManuals();
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : 'Unable to upload the Master Record PDF.',
      );
    } finally {
      setUploadingMasterRecord(null);
    }
  }

  async function handleOpenMasterRecord(
    record: LabManualMasterRecord,
  ) {
    try {
      setOpeningMasterRecord(record.id);
      setError(null);

      const signedUrl = await getLabManualRecordPdfUrl(
        record.file_path,
      );

      window.open(signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      console.error(err);
      setError('Unable to open the Master Record PDF.');
    } finally {
      setOpeningMasterRecord(null);
    }
  }

  async function handleDeleteMasterRecord(
    record: LabManualMasterRecord,
  ) {
    if (!canManage) {
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to delete "${record.file_name}"?`,
    );

    if (!confirmed) {
      return;
    }

    try {
      setDeletingMasterRecord(record.id);
      setError(null);

      await deleteMasterRecordPdf(
        record.id,
        record.file_path,
      );

      await loadManuals();
    } catch (err) {
      console.error(err);
      await loadManuals();
      setError(err instanceof Error ? err.message : 'Unable to delete the Master Record PDF.');
    } finally {
      setDeletingMasterRecord(null);
    }
  }

  async function handleStudentRecordUpload(
    manual: LabManual,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    if (!canManage) {
      return;
    }

    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file) {
      return;
    }

    try {
      setUploadingStudentRecord(manual.id);
      setError(null);

      await uploadStudentRecordPdf(manual.id, file);
      await loadManuals();
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : 'Unable to upload the Student Record PDF.',
      );
    } finally {
      setUploadingStudentRecord(null);
    }
  }

  async function handleOpenStudentRecord(
    record: LabManualStudentRecord,
  ) {
    try {
      setOpeningStudentRecord(record.id);
      setError(null);

      const signedUrl = await getLabManualRecordPdfUrl(
        record.file_path,
      );

      window.open(signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      console.error(err);
      setError('Unable to open the Student Record PDF.');
    } finally {
      setOpeningStudentRecord(null);
    }
  }

  async function handleDeleteStudentRecord(
    record: LabManualStudentRecord,
  ) {
    if (!canManage) {
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to delete "${record.file_name}"?`,
    );

    if (!confirmed) {
      return;
    }

    try {
      setDeletingStudentRecord(record.id);
      setError(null);

      await deleteStudentRecordPdf(
        record.id,
        record.file_path,
      );

      await loadManuals();
    } catch (err) {
      console.error(err);
      await loadManuals();
      setError(err instanceof Error ? err.message : 'Unable to delete the Student Record PDF.');
    } finally {
      setDeletingStudentRecord(null);
    }
  }

  async function handleDelete(id: string) {
    if (!canManage) {
      return;
    }

    const confirmed = window.confirm(
      'Are you sure you want to delete this lab manual?',
    );

    if (!confirmed) {
      return;
    }

    try {
      setError(null);

      await deleteLabManual(id);
      await loadManuals();
    } catch (err) {
      console.error(err);
      await loadManuals();
      setError(err instanceof Error ? err.message : 'Unable to delete the lab manual.');
    }
  }

  const filteredManuals = manuals.filter((manual) => {
    const query = search.trim().toLowerCase();

    if (!query) {
      return true;
    }

    return (
      manual.manual_id.toLowerCase().includes(query) ||
      manual.sem.toLowerCase().includes(query) ||
      manual.subject_code.toLowerCase().includes(query) ||
      manual.title.toLowerCase().includes(query) ||
      manual.regulation.toLowerCase().includes(query) ||
      manual.batch.toLowerCase().includes(query) ||
      manual.academic_year.toLowerCase().includes(query) ||
      manual.faculty_in_charge.toLowerCase().includes(query)
    );
  });

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Lab Manual
          </h1>

          <p className="text-sm text-gray-500">
            {canManage
              ? 'Manage laboratory manuals and academic records.'
              : 'View laboratory manuals and academic records.'}
          </p>
        </div>

        {canManage && (
          <Button onClick={openAddForm}>
            <Plus className="mr-2 h-4 w-4" />
            Add Lab Manual
          </Button>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />

        <input
          type="text"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by Manual ID, subject code, title, batch..."
          className="w-full rounded-lg border border-gray-300 py-2.5 pl-10 pr-4 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />
      </div>

      {canManage && showForm && (
        <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
          <div className="mb-6">
            <h2 className="text-lg font-semibold text-gray-900">
              {editingId ? 'Edit Lab Manual' : 'Add Lab Manual'}
            </h2>

            <p className="mt-1 text-sm text-gray-500">
              S.No and Manual ID are generated automatically.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="grid grid-cols-1 gap-5 md:grid-cols-2"
          >
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                S.No
              </label>

              <input
                type="text"
                value={
                  editingId
                    ? manuals.find(
                        (item) => item.id === editingId,
                      )?.serial_number ?? ''
                    : 'Auto-generated'
                }
                disabled
                className="w-full rounded-lg border border-gray-300 bg-gray-100 px-3 py-2.5 text-sm text-gray-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Manual ID
              </label>

              <input
                type="text"
                value={
                  editingId
                    ? manuals.find(
                        (item) => item.id === editingId,
                      )?.manual_id ?? ''
                    : 'Auto-generated (CBL0001...)'
                }
                disabled
                className="w-full rounded-lg border border-gray-300 bg-gray-100 px-3 py-2.5 text-sm text-gray-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Sem <span className="text-red-500">*</span>
              </label>

              <select
                value={form.sem}
                onChange={(event) =>
                  updateField('sem', event.target.value)
                }
                required
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm"
              >
                <option value="">Select Semester</option>
                <option value="1">1</option>
                <option value="2">2</option>
                <option value="3">3</option>
                <option value="4">4</option>
                <option value="5">5</option>
                <option value="6">6</option>
                <option value="7">7</option>
                <option value="8">8</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Subject Code <span className="text-red-500">*</span>
              </label>

              <input
                type="text"
                value={form.subject_code}
                onChange={(event) =>
                  updateField('subject_code', event.target.value)
                }
                required
                placeholder="Example: CS8591"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Title <span className="text-red-500">*</span>
              </label>

              <input
                type="text"
                value={form.title}
                onChange={(event) =>
                  updateField('title', event.target.value)
                }
                required
                placeholder="Enter lab manual title"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
              />
            </div>

            <div className="rounded-lg border border-blue-100 bg-blue-50 p-4 md:col-span-2">
              <h3 className="text-sm font-semibold text-blue-900">
                Master Record and Student Record PDFs
              </h3>

              <p className="mt-1 text-sm text-blue-800">
                Save the lab manual first. After saving, you can
                upload multiple Master Record PDFs and multiple
                Student Record PDFs from the table.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Regulation <span className="text-red-500">*</span>
              </label>

              <input
                type="text"
                value={form.regulation}
                onChange={(event) =>
                  updateField('regulation', event.target.value)
                }
                required
                placeholder="Example: 2021"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Batch <span className="text-red-500">*</span>
              </label>

              <input
                type="text"
                value={form.batch}
                onChange={(event) =>
                  updateField('batch', event.target.value)
                }
                required
                placeholder="Example: 2022-2026"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Academic Year <span className="text-red-500">*</span>
              </label>

              <input
                type="text"
                value={form.academic_year}
                onChange={(event) =>
                  updateField('academic_year', event.target.value)
                }
                required
                placeholder="Example: 2025-26"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Faculty In-Charge <span className="text-red-500">*</span>
              </label>

              <input
                type="text"
                value={form.faculty_in_charge}
                onChange={(event) =>
                  updateField('faculty_in_charge', event.target.value)
                }
                required
                placeholder="Enter faculty name"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Status <span className="text-red-500">*</span>
              </label>

              <select
                value={form.status}
                onChange={(event) =>
                  updateField('status', event.target.value)
                }
                required
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm"
              >
                <option value="Planned">Planned</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium text-gray-700">
                General PDF File
              </label>

              <p className="text-sm text-gray-600">
                Save the lab manual first, then upload the general
                PDF from the table.
              </p>
            </div>

            <div className="flex justify-end gap-3 md:col-span-2">
              <button
                type="button"
                onClick={closeForm}
                disabled={saving}
                className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saving
                  ? 'Saving...'
                  : editingId
                    ? 'Update'
                    : 'Add Lab Manual'}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div
          ref={labManualScrollRef}
          onMouseDown={handleMouseDown}
          onMouseLeave={(event) => {
            if (isDragging.current) {
              endDrag(event.currentTarget);
            }
          }}
          className="overflow-x-auto cursor-grab"
        >
          <table className="min-w-[2200px] w-full text-left text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 font-semibold text-gray-700">
                  S.No
                </th>

                <th className="px-4 py-3 font-semibold text-gray-700">
                  Manual ID
                </th>

                <th className="px-4 py-3 font-semibold text-gray-700">
                  Sem
                </th>

                <th className="px-4 py-3 font-semibold text-gray-700">
                  Subject Code
                </th>

                <th className="px-4 py-3 font-semibold text-gray-700">
                  Title
                </th>

                <th className="px-4 py-3 font-semibold text-gray-700">
                  Master Record PDFs
                </th>

                <th className="px-4 py-3 font-semibold text-gray-700">
                  Student Record PDFs
                </th>

                <th className="px-4 py-3 font-semibold text-gray-700">
                  Regulation
                </th>

                <th className="px-4 py-3 font-semibold text-gray-700">
                  Batch
                </th>

                <th className="px-4 py-3 font-semibold text-gray-700">
                  Academic Year
                </th>

                <th className="px-4 py-3 font-semibold text-gray-700">
                  Faculty In-Charge
                </th>

                <th className="px-4 py-3 font-semibold text-gray-700">
                  Status
                </th>

                <th className="px-4 py-3 font-semibold text-gray-700">
                  PDF File
                </th>

                <th className="px-4 py-3 text-right font-semibold text-gray-700">
                  Resources
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={14}
                    className="px-4 py-10 text-center text-gray-500"
                  >
                    Loading lab manuals...
                  </td>
                </tr>
              ) : filteredManuals.length === 0 ? (
                <tr>
                  <td
                    colSpan={14}
                    className="px-4 py-10 text-center text-gray-500"
                  >
                    No lab manuals found.
                  </td>
                </tr>
              ) : (
                filteredManuals.map((manual) => {
                  const masterRecords =
                    masterRecordsByManualId[manual.id] ?? [];

                  const studentRecords =
                    studentRecordsByManualId[manual.id] ?? [];

                  return (
                    <tr
                      key={manual.id}
                      className="hover:bg-gray-50"
                    >
                      <td className="px-4 py-3 font-medium text-gray-900">
                        {manual.serial_number}
                      </td>

                      <td className="px-4 py-4 font-medium text-slate-900">
                        {manual.manual_id}
                      </td>

                      <td className="px-4 py-3">
                        {manual.sem}
                      </td>

                      <td className="px-4 py-3 font-medium">
                        {manual.subject_code}
                      </td>

                      <td className="max-w-xs px-4 py-3">
                        <div className="truncate">
                          {manual.title}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex min-w-[280px] flex-col gap-3">
                          {masterRecords.length === 0 ? (
                            <span className="text-gray-400">
                              No Master Record PDFs
                            </span>
                          ) : (
                            <div className="space-y-2">
                              {masterRecords.map((record, index) => (
                                <div
                                  key={record.id}
                                  className="rounded-lg border border-gray-200 bg-gray-50 p-2"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleOpenMasterRecord(
                                        record,
                                      )
                                    }
                                    disabled={
                                      openingMasterRecord ===
                                      record.id
                                    }
                                    className="inline-flex max-w-full items-center gap-1 text-left text-blue-600 hover:underline disabled:opacity-50"
                                  >
                                    <span className="truncate">
                                      {openingMasterRecord ===
                                      record.id
                                        ? 'Opening...'
                                        : `${index + 1}. ${record.file_name}`}
                                    </span>

                                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                                  </button>

                                  {canManage && (
                                    <div className="mt-1">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleDeleteMasterRecord(
                                            record,
                                          )
                                        }
                                        disabled={
                                          deletingMasterRecord ===
                                          record.id
                                        }
                                        className="text-xs font-medium text-red-600 hover:underline disabled:opacity-50"
                                      >
                                        {deletingMasterRecord ===
                                        record.id
                                          ? 'Deleting...'
                                          : 'Delete'}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {canManage && (
                            <label className="w-fit cursor-pointer rounded-lg border border-gray-300 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100">
                              {uploadingMasterRecord === manual.id
                                ? 'Uploading...'
                                : 'Add Master Record PDF'}

                              <input
                                type="file"
                                accept="application/pdf,.pdf"
                                className="hidden"
                                disabled={
                                  uploadingMasterRecord ===
                                  manual.id
                                }
                                onChange={(event) =>
                                  void handleMasterRecordUpload(
                                    manual,
                                    event,
                                  )
                                }
                              />
                            </label>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex min-w-[260px] flex-col gap-3">
                          {studentRecords.length === 0 ? (
                            <span className="text-gray-400">
                              No Student Record PDFs
                            </span>
                          ) : (
                            <div className="space-y-2">
                              {studentRecords.map((record, index) => (
                                <div
                                  key={record.id}
                                  className="rounded-lg border border-gray-200 bg-gray-50 p-2"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleOpenStudentRecord(
                                        record,
                                      )
                                    }
                                    disabled={
                                      openingStudentRecord ===
                                      record.id
                                    }
                                    className="inline-flex max-w-full items-center gap-1 text-left text-blue-600 hover:underline disabled:opacity-50"
                                  >
                                    <span className="truncate">
                                      {openingStudentRecord ===
                                      record.id
                                        ? 'Opening...'
                                        : `${index + 1}. ${record.file_name}`}
                                    </span>

                                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                                  </button>

                                  {canManage && (
                                    <div className="mt-1">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleDeleteStudentRecord(
                                            record,
                                          )
                                        }
                                        disabled={
                                          deletingStudentRecord ===
                                          record.id
                                        }
                                        className="text-xs font-medium text-red-600 hover:underline disabled:opacity-50"
                                      >
                                        {deletingStudentRecord ===
                                        record.id
                                          ? 'Deleting...'
                                          : 'Delete'}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {canManage && (
                            <label className="w-fit cursor-pointer rounded-lg border border-gray-300 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100">
                              {uploadingStudentRecord === manual.id
                                ? 'Uploading...'
                                : 'Add Student Record PDF'}

                              <input
                                type="file"
                                accept="application/pdf,.pdf"
                                className="hidden"
                                disabled={
                                  uploadingStudentRecord ===
                                  manual.id
                                }
                                onChange={(event) =>
                                  void handleStudentRecordUpload(
                                    manual,
                                    event,
                                  )
                                }
                              />
                            </label>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        {manual.regulation}
                      </td>

                      <td className="px-4 py-3">
                        {manual.batch}
                      </td>

                      <td className="px-4 py-3">
                        {manual.academic_year}
                      </td>

                      <td className="px-4 py-3">
                        {manual.faculty_in_charge}
                      </td>

                      <td className="px-4 py-3">
                        <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-700">
                          {manual.status}
                        </span>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex min-w-[180px] flex-col gap-2">
                          {manual.file_path ? (
                            <button
                              type="button"
                              onClick={() => void handleOpenPdf(manual)}
                              disabled={openingPdfId === manual.id}
                              className="inline-flex items-center gap-1 text-left text-blue-600 hover:underline disabled:opacity-50"
                            >
                              {openingPdfId === manual.id
                                ? 'Opening...'
                                : manual.file_name || 'Open PDF'}

                              <ExternalLink className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <span className="text-gray-400">
                              No PDF
                            </span>
                          )}

                          {canManage && (
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="cursor-pointer rounded-lg border border-gray-300 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50">
                                {uploadingPdfId === manual.id
                                  ? 'Uploading...'
                                  : manual.file_path
                                    ? 'Replace'
                                    : 'Upload PDF'}

                                <input
                                  type="file"
                                  accept="application/pdf,.pdf"
                                  className="hidden"
                                  disabled={
                                    uploadingPdfId === manual.id
                                  }
                                  onChange={(event) =>
                                    void handlePdfUpload(manual, event)
                                  }
                                />
                              </label>

                              {manual.file_path && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleDeletePdf(manual)
                                  }
                                  className="text-xs font-medium text-red-600 hover:underline"
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          {canManage && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditForm(manual)}
                                className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-blue-600"
                                title="Edit"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  void handleDelete(manual.id)
                                }
                                className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-red-600"
                                title="Delete"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          )}

                          {!canManage &&
                            masterRecords.length === 0 &&
                            studentRecords.length === 0 &&
                            !manual.file_path && (
                              <span className="text-sm text-gray-400">
                                No resources
                              </span>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="text-sm text-gray-500">
        Showing {filteredManuals.length} of {manuals.length} lab manuals
      </div>
    </div>
  );
}
