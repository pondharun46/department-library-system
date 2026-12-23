import { beforeEach, describe, expect, it, vi } from 'vitest';

const supabaseMocks = vi.hoisted(() => ({
  from: vi.fn(),
}));

const auditMocks = vi.hoisted(() => ({
  createAuditLog: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../lib/supabase', () => ({ supabase: supabaseMocks }));
vi.mock('./auditLogs', () => auditMocks);

import {
  createReport,
  deleteReport,
  getReportById,
  getReports,
  updateReport,
} from './reports';
import type { Report } from '../types';

const baseReport: Report = {
  id: 'report-1',
  report_code: 'CBR001',
  serial_number: 1,
  batch: '2022-2026',
  register_number: '22CS001',
  student_name: 'Priya Nair',
  project_title: 'Smart Library Attendance Tracker',
  supervisor_name: 'Dr. Rao',
  report_date: '2026-04-10',
  project_type: 'External',
  status: 'Planned',
  file_path: null,
  file_name: null,
  file_size: null,
  file_type: null,
  created_at: '2026-04-10T10:00:00Z',
  updated_at: '2026-04-10T10:00:00Z',
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('getReports', () => {
  it('fetches reports ordered by serial number', async () => {
    const mockReports = [baseReport];

    supabaseMocks.from.mockReturnValue({
      select: vi.fn().mockReturnValue({
        order: vi.fn().mockResolvedValue({ data: mockReports, error: null }),
      }),
    });

    const result = await getReports();
    expect(result).toEqual(mockReports);
    expect(supabaseMocks.from).toHaveBeenCalledWith('reports');
  });

  it('throws when the query fails', async () => {
    supabaseMocks.from.mockReturnValue({
      select: vi.fn().mockReturnValue({
        order: vi.fn().mockResolvedValue({ data: null, error: new Error('DB error') }),
      }),
    });

    await expect(getReports()).rejects.toThrow('DB error');
  });
});

describe('getReportById', () => {
  it('fetches a single report by ID', async () => {
    supabaseMocks.from.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: baseReport, error: null }),
        }),
      }),
    });

    const result = await getReportById('report-1');
    expect(result).toEqual(baseReport);
    expect(supabaseMocks.from).toHaveBeenCalledWith('reports');
  });

  it('throws when the report is not found', async () => {
    supabaseMocks.from.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: null, error: new Error('Not found') }),
        }),
      }),
    });

    await expect(getReportById('missing')).rejects.toThrow('Not found');
  });
});

describe('createReport', () => {
  it('creates a report and returns it', async () => {
    const input = {
      report_code: 'CBR002',
      batch: '2022-2026',
      register_number: '22CS002',
      student_name: 'Arun Kumar',
      project_title: 'Automated Shelf Inventory',
      supervisor_name: 'Dr. Meera',
      report_date: '2026-04-11',
      project_type: 'Internal' as const,
      status: 'Planned' as const,
      file_path: null,
      file_name: null,
      file_size: null,
      file_type: null,
    };

    const createdReport = { ...baseReport, ...input, id: 'report-2', serial_number: 2 };

    supabaseMocks.from.mockReturnValue({
      insert: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: createdReport, error: null }),
        }),
      }),
    });

    const result = await createReport(input);
    expect(result).toEqual(createdReport);
    expect(supabaseMocks.from).toHaveBeenCalledWith('reports');
  });

  it('throws when insert fails', async () => {
    const input = {
      report_code: 'CBR003',
      batch: '2022-2026',
      register_number: '22CS003',
      student_name: 'S3',
      project_title: 'P3',
      supervisor_name: 'D3',
      report_date: '2026-04-12',
      project_type: 'Internal' as const,
      status: 'Planned' as const,
      file_path: null,
      file_name: null,
      file_size: null,
      file_type: null,
    };

    supabaseMocks.from.mockReturnValue({
      insert: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: null, error: new Error('Insert failed') }),
        }),
      }),
    });

    await expect(createReport(input)).rejects.toThrow('Insert failed');
  });
});

describe('updateReport', () => {
  it('updates a report and returns it', async () => {
    const updates = { status: 'Completed' as const };
    const updatedReport = { ...baseReport, ...updates };

    supabaseMocks.from.mockReturnValue({
      update: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({ data: updatedReport, error: null }),
          }),
        }),
      }),
    });

    const result = await updateReport('report-1', updates);
    expect(result).toEqual(updatedReport);
  });

  it('throws when update fails', async () => {
    supabaseMocks.from.mockReturnValue({
      update: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({ data: null, error: new Error('Update failed') }),
          }),
        }),
      }),
    });

    await expect(updateReport('report-1', { status: 'Completed' })).rejects.toThrow('Update failed');
  });
});

describe('deleteReport', () => {
  it('deletes a report with no attachments', async () => {
    supabaseMocks.from.mockImplementation((table: string) => {
      if (table === 'report_files') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        };
      }
      if (table === 'reports') {
        return {
          delete: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ error: null }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    await deleteReport('report-1');
    expect(supabaseMocks.from).toHaveBeenCalledWith('report_files');
    expect(supabaseMocks.from).toHaveBeenCalledWith('reports');
  });

  it('throws when the report has attachments', async () => {
    supabaseMocks.from.mockImplementation((table: string) => {
      if (table === 'report_files') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ data: [{ id: 'file-1' }], error: null }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    await expect(deleteReport('report-1')).rejects.toThrow(
      'The report still has attachment records.',
    );
  });
});
