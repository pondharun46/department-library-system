// @vitest-environment jsdom
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

function csvFile(name: string, content: string): File {
  const file = new File([content], name, { type: 'text/csv' });
  Object.defineProperty(file, 'text', {
    configurable: true,
    value: () => Promise.resolve(content),
  });
  return file;
}

async function renderReady(reports: Report[] = [makeReport()]) {
  mocks.getReports.mockResolvedValue(reports);
  mocks.getReportFiles.mockResolvedValue([]);
  render(<ReportsPage />);
  await screen.findByText('Project Reports');
}

async function openImporter(reports: Report[] = [makeReport()]) {
  await renderReady(reports);
  fireEvent.click(
    await screen.findByRole('button', { name: /Import reports/ }),
  );
  return screen.getByRole('dialog', { name: 'Bulk report import' });
}

function uploadCsv(dialog: HTMLElement, name: string, content: string) {
  fireEvent.change(
    within(dialog).getByLabelText('Upload report import CSV'),
    {
      target: { files: [csvFile(name, content)] },
    },
  );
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
      within(dialog).getByRole('button', { name: /Download CSV template/ }),
    );

    expect(mocks.downloadTextFile).toHaveBeenCalledWith(
      'report-import-template.csv',
      expect.stringContaining(
        'report_code,batch,register_number,student_name,project_title,supervisor_name,report_date,project_type,status',
      ),
    );
  });

  it('rejects non-CSV files and CSVs missing project_title', async () => {
    const dialog = await openImporter();

    uploadCsv(dialog, 'reports.xlsx', 'project_title\nTest\n');
    expect(
      await within(dialog).findByText(
        'Please upload a CSV file. Excel import is not supported.',
      ),
    ).toBeInTheDocument();

    uploadCsv(dialog, 'bad-headers.csv', 'batch,student_name\n2022,Priya\n');
    expect(
      await within(dialog).findByText(
        'Missing required CSV column: project_title',
      ),
    ).toBeInTheDocument();
  });

  it('previews valid rows with auto-generated IDs and blocks invalid rows', async () => {
    const dialog = await openImporter([makeReport({ report_code: 'CBR001' })]);

    uploadCsv(
      dialog,
      'reports.csv',
      [
        'report_code,batch,register_number,student_name,project_title,supervisor_name,report_date,project_type,status',
        ',2022-2026,22CS002,Priya Nair,AI Search,Dr. Rao,2026-04-16,External,Completed',
        'CBR001,2022-2026,22CS003,Arun,Broken Date,Dr. X,not-a-date,Internal,InvalidStatus',
      ].join('\n'),
    );

    expect(
      await within(dialog).findByText(/1 invalid/),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('CBR002')).toBeInTheDocument();
    expect(within(dialog).getByText('Auto')).toBeInTheDocument();
    expect(
      within(dialog).getByText('Report ID "CBR001" already exists.'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText('Date must be in YYYY-MM-DD format.'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        'Unknown status "InvalidStatus". Use Planned, In Progress, or Completed.',
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: 'Import 2 reports' }),
    ).toBeDisabled();
  });
});

describe('ReportsPage bulk import submission', () => {
  it('submits valid rows, displays result summary, and reloads reports on Done', async () => {
    mocks.importReports.mockResolvedValue({
      totalRows: 1,
      createdCount: 1,
      failureCount: 0,
      results: [
        {
          rowNumber: 2,
          reportCode: 'CBR002',
          projectTitle: 'AI Search',
          reportId: 'report-2',
        },
      ],
    });
    const dialog = await openImporter([makeReport({ report_code: 'CBR001' })]);

    uploadCsv(
      dialog,
      'valid.csv',
      [
        'batch,register_number,student_name,project_title,supervisor_name,report_date,project_type,status',
        '2022-2026,22CS002,Priya Nair,AI Search,Dr. Rao,2026-04-16,External,Completed',
      ].join('\n'),
    );

    await within(dialog).findByText(/all rows valid/);

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Import 1 report' }),
    );

    await waitFor(() =>
      expect(mocks.importReports).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            batch: '2022-2026',
            register_number: '22CS002',
            student_name: 'Priya Nair',
            project_title: 'AI Search',
            supervisor_name: 'Dr. Rao',
            report_date: '2026-04-16',
            project_type: 'External',
            status: 'Completed',
          }),
        ],
        { existingReportCodes: ['CBR001'] },
      ),
    );

    expect(
      await within(dialog).findByText('1 of 1 reports imported.'),
    ).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));

    expect(
      await screen.findByText('1 report imported.'),
    ).toBeInTheDocument();
    expect(mocks.getReports).toHaveBeenCalledTimes(2);
  });

  it('shows failed row details when import partially fails', async () => {
    mocks.importReports.mockResolvedValue({
      totalRows: 1,
      createdCount: 0,
      failureCount: 1,
      results: [
        {
          rowNumber: 2,
          reportCode: 'CBR002',
          projectTitle: 'AI Search',
          error: 'This Report ID is already in use.',
        },
      ],
    });
    const dialog = await openImporter();

    uploadCsv(
      dialog,
      'partial.csv',
      [
        'report_code,batch,register_number,student_name,project_title,supervisor_name,report_date',
        'CBR002,2022-2026,22CS002,Priya Nair,AI Search,Dr. Rao,2026-04-16',
      ].join('\n'),
    );

    await within(dialog).findByText(/all rows valid/);
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Import 1 report' }),
    );

    expect(
      await within(dialog).findByText(
        '0 of 1 reports imported. 1 row(s) failed.',
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText('This Report ID is already in use.'),
    ).toBeInTheDocument();
  });
});
