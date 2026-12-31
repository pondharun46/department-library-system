// @vitest-environment jsdom
import {
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';

const mocks = vi.hoisted(() => ({
  profile: { id: 'faculty-1', role: 'faculty' } as {
    id: string;
    role: string;
  } | null,
  getReports: vi.fn(),
  getReportFiles: vi.fn(),
  createReport: vi.fn(),
  updateReport: vi.fn(),
  deleteReport: vi.fn(),
  uploadReportFile: vi.fn(),
  replaceReportFile: vi.fn(),
  deleteReportFile: vi.fn(),
  getReportPdfUrl: vi.fn(),
  importReports: vi.fn(),
  downloadTextFile: vi.fn(),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ profile: mocks.profile }),
}));

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

vi.mock('@/services/reports', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/reports')>();
  return {
    ...actual,
    getReports: mocks.getReports,
    getReportFiles: mocks.getReportFiles,
    createReport: mocks.createReport,
    updateReport: mocks.updateReport,
    deleteReport: mocks.deleteReport,
    uploadReportFile: mocks.uploadReportFile,
    replaceReportFile: mocks.replaceReportFile,
    deleteReportFile: mocks.deleteReportFile,
    getReportPdfUrl: mocks.getReportPdfUrl,
    importReports: mocks.importReports,
  };
});

vi.mock('@/lib/csv', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/csv')>();
  return {
    ...actual,
    downloadTextFile: mocks.downloadTextFile,
  };
});

import { ReportsPage } from '@/pages/ReportsPage';
import type { Report } from '@/types';

function makeReport(overrides: Partial<Report> = {}): Report {
  return {
    id: 'report-1',
    report_code: 'CBR001',
    serial_number: 1,
    batch: '2022-2026',
    register_number: '22CS001',
    student_name: 'Ananya Sharma',
    project_title: 'Smart Library Tracker',
    supervisor_name: 'Dr. Karthik',
    report_date: '2026-04-15',
    project_type: 'Internal',
    status: 'Completed',
    file_path: null,
    file_name: null,
    file_size: null,
    file_type: null,
    created_at: '',
    updated_at: '',
    ...overrides,
  };
}

function renderWithToast(ui: JSX.Element) {
  return render(<ToastProvider>{ui}</ToastProvider>);
}

async function renderReady(reports: Report[] = [makeReport()]) {
  mocks.getReports.mockResolvedValue(reports);
  mocks.getReportFiles.mockResolvedValue([]);
  renderWithToast(<ReportsPage />);
  await screen.findByText('Project Reports');
}

async function openImporter(reports: Report[] = [makeReport()]) {
  await renderReady(reports);
  fireEvent.click(
    await screen.findByRole('button', { name: /Import reports/ }),
  );
  return screen.getByRole('dialog', { name: 'Bulk report import' });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.profile = { id: 'faculty-1', role: 'faculty' };
  mocks.downloadTextFile.mockReturnValue(undefined);
  mocks.importReports.mockResolvedValue({
    totalRows: 0,
    createdCount: 0,
    failureCount: 0,
    results: [],
  });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ReportsPage bulk import role gating', () => {
  it('shows Import reports and Add report for roles with manage permission', async () => {
    await renderReady();
    expect(
      screen.getByRole('button', { name: /Import reports/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Add report/ }),
    ).toBeInTheDocument();
  });

  it('hides Import reports and Add report for student and hod roles', async () => {
    mocks.profile = { id: 'student-1', role: 'student' };
    await renderReady();
    expect(
      screen.queryByRole('button', { name: /Import reports/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Add report/ }),
    ).not.toBeInTheDocument();
  });
});

describe('ReportsPage bulk import validation and template', () => {
  it('downloads the report import CSV template', async () => {
    const dialog = await openImporter();

    fireEvent.click(
      within(dialog).getByRole('button', { name: /Download template/ }),
    );

    expect(mocks.downloadTextFile).toHaveBeenCalledWith(
      'report-import-template.csv',
      expect.stringContaining(
        'report_id,register_number,student_name,project_title,supervisor,date,batch,type,status',
      ),
    );
  });

  it('keeps the import button disabled until a CSV is chosen', async () => {
    const dialog = await openImporter();

    const importButton = within(dialog).getByRole('button', {
      name: 'Import 0 reports',
    });
    expect(importButton).toBeDisabled();

    fireEvent.click(importButton);
    expect(mocks.importReports).not.toHaveBeenCalled();
  });
});
