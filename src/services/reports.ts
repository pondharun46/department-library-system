import { supabase } from '../lib/supabase';
import type { Report } from '../types';
import {
  buildCsv,
  downloadTextFile,
  parseCsvLines,
} from '@/lib/csv';

export const REPORT_FILES_BUCKET = 'report-files';
export const REPORT_FILES_TABLE = 'report_files';

export const MAX_REPORT_PDF_SIZE = 10 * 1024 * 1024;

/* -------------------------------------------------------------------------- */
/* TYPES                                                                      */
/* -------------------------------------------------------------------------- */

export type ReportFileMetadata = {
  file_path: string;
  file_name: string;
  file_size: number;
  file_type: string;
};

export type ReportFile = ReportFileMetadata & {
  id: string;
  report_id: string;
  created_at: string;
};

/* -------------------------------------------------------------------------- */
/* REPORT CRUD                                                                */
/* -------------------------------------------------------------------------- */

export async function getReports(): Promise<Report[]> {
  const { data, error } = await supabase
    .from('reports')
    .select('*')
    .order('serial_number', { ascending: true });

  if (error) {
    throw error;
  }

  return data ?? [];
}

export async function getReportById(
  id: string,
): Promise<Report> {
  const { data, error } = await supabase
    .from('reports')
    .select('*')
    .eq('id', id)
    .single();

  if (error) {
    throw error;
  }

  return data;
}

export async function createReport(
  report: Omit<
    Report,
    'id' | 'serial_number' | 'created_at' | 'updated_at'
  >,
): Promise<Report> {
  const { data, error } = await supabase
    .from('reports')
    .insert(report)
    .select()
    .single();

  if (error) {
    throw error;
  }

  return data;
}

export async function updateReport(
  id: string,
  report: Partial<
    Omit<
      Report,
      'id' | 'serial_number' | 'created_at' | 'updated_at'
    >
  >,
): Promise<Report> {
  const { data, error } = await supabase
    .from('reports')
    .update(report)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    throw error;
  }

  return data;
}

export async function deleteReport(
  id: string,
): Promise<void> {
  const { data: attachments, error: attachmentsError } = await supabase
    .from(REPORT_FILES_TABLE)
    .select('id')
    .eq('report_id', id);

  if (attachmentsError) {
    throw new Error(
      `Unable to verify report attachments before deletion: ${attachmentsError.message}`,
    );
  }

  if (attachments?.length) {
    throw new Error(
      'The report still has attachment records. Delete or recover every attachment before deleting the report.',
    );
  }

  const { error } = await supabase
    .from('reports')
    .delete()
    .eq('id', id);

  if (error) {
    throw error;
  }
}

/* -------------------------------------------------------------------------- */
/* PDF VALIDATION                                                             */
/* -------------------------------------------------------------------------- */

function sanitizeFileName(
  fileName: string,
): string {
  return fileName
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_');
}

function validatePdfFile(file: File): void {
  const isPdfByName = file.name
    .toLowerCase()
    .endsWith('.pdf');

  const isPdfByType =
    file.type === 'application/pdf' ||
    file.type === '';

  if (!isPdfByName || !isPdfByType) {
    throw new Error('Only PDF files are allowed.');
  }

  if (file.size === 0) {
    throw new Error('The selected PDF file is empty.');
  }

  if (file.size > MAX_REPORT_PDF_SIZE) {
    throw new Error(
      'The PDF file must be smaller than 10 MB.',
    );
  }
}

/* -------------------------------------------------------------------------- */
/* STORAGE HELPERS                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Uploads a PDF to Supabase Storage.
 *
 * This function only uploads the file and returns its metadata.
 * It does not insert a database record.
 */
export async function uploadReportPdf(
  reportId: string,
  file: File,
): Promise<ReportFileMetadata> {
  validatePdfFile(file);

  const safeFileName = sanitizeFileName(file.name);

  const filePath = [
    reportId,
    `${crypto.randomUUID()}-${safeFileName}`,
  ].join('/');

  const { error: uploadError } = await supabase.storage
    .from(REPORT_FILES_BUCKET)
    .upload(filePath, file, {
      cacheControl: '3600',
      contentType: 'application/pdf',
      upsert: false,
    });

  if (uploadError) {
    throw uploadError;
  }

  return {
    file_path: filePath,
    file_name: file.name,
    file_size: file.size,
    file_type: 'application/pdf',
  };
}

export async function deleteReportPdf(
  filePath: string,
): Promise<void> {
  if (!filePath.trim()) {
    return;
  }

  const { error } = await supabase.storage
    .from(REPORT_FILES_BUCKET)
    .remove([filePath]);

  if (error) {
    throw error;
  }
}

export async function getReportPdfUrl(
  filePath: string,
  expiresInSeconds = 300,
): Promise<string> {
  if (!filePath.trim()) {
    throw new Error(
      'A PDF file path is required.',
    );
  }

  const { data, error } = await supabase.storage
    .from(REPORT_FILES_BUCKET)
    .createSignedUrl(
      filePath,
      expiresInSeconds,
    );

  if (error) {
    throw error;
  }

  return data.signedUrl;
}

/* -------------------------------------------------------------------------- */
/* MULTIPLE PDF FILE HELPERS                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Returns all PDF files attached to one report.
 */
export async function getReportFiles(
  reportId: string,
): Promise<ReportFile[]> {
  const { data, error } = await supabase
    .from(REPORT_FILES_TABLE)
    .select('*')
    .eq('report_id', reportId)
    .order('created_at', {
      ascending: true,
    });

  if (error) {
    throw error;
  }

  return data ?? [];
}

/**
 * Uploads a PDF to Storage and creates a record in report_files.
 */
export async function uploadReportFile(
  reportId: string,
  file: File,
): Promise<ReportFile> {
  const uploadedFile = await uploadReportPdf(
    reportId,
    file,
  );

  try {
    const { data, error } = await supabase
      .from(REPORT_FILES_TABLE)
      .insert({
        report_id: reportId,
        file_path: uploadedFile.file_path,
        file_name: uploadedFile.file_name,
        file_size: uploadedFile.file_size,
        file_type: uploadedFile.file_type,
      })
      .select()
      .single();

    if (error) {
      throw error;
    }

    return data;
  } catch (error) {
    try {
      await deleteReportPdf(uploadedFile.file_path);
    } catch (cleanupError) {
      const originalMessage = error instanceof Error ? error.message : String(error);
      const cleanupMessage = cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
      throw new Error(
        `Report metadata was not saved. The uploaded file remains at "${uploadedFile.file_path}" because cleanup also failed: ${cleanupMessage}. Original error: ${originalMessage}`,
      );
    }
    throw error;
  }
}

/**
 * Deletes one PDF record and its Storage file.
 */
export async function deleteReportFile(
  fileId: string,
  filePath: string,
): Promise<void> {
  const { data: metadata, error: lookupError } = await supabase
    .from(REPORT_FILES_TABLE)
    .select('*')
    .eq('id', fileId)
    .maybeSingle();

  if (lookupError) {
    throw lookupError;
  }

  if (!metadata) {
    try {
      await deleteReportPdf(filePath);
      return;
    } catch (storageError) {
      const message = storageError instanceof Error ? storageError.message : String(storageError);
      throw new Error(
        `Attachment metadata is already missing and Storage cleanup failed for "${filePath}": ${message}. Retry cleanup for this path.`,
      );
    }
  }

  if (metadata.file_path !== filePath) {
    throw new Error(
      'The attachment path changed while this view was open. Refresh the report list and retry.',
    );
  }

  const { data: deletedRows, error: deleteError } = await supabase
    .from(REPORT_FILES_TABLE)
    .delete()
    .eq('id', fileId)
    .select('id');

  if (deleteError) {
    throw deleteError;
  }

  if (!deletedRows?.length) {
    throw new Error('The attachment record was not deleted. Refresh and retry.');
  }

  try {
    await deleteReportPdf(metadata.file_path);
  } catch (storageError) {
    try {
      const { error: restoreError } = await supabase
        .from(REPORT_FILES_TABLE)
        .insert(metadata);

      if (restoreError) {
        throw restoreError;
      }
    } catch (restoreError) {
      const storageMessage = storageError instanceof Error ? storageError.message : String(storageError);
      const restoreMessage = restoreError instanceof Error ? restoreError.message : String(restoreError);
      throw new Error(
        `Storage deletion failed for "${metadata.file_path}" and its attachment record could not be restored. The file may be unreferenced; retry after reviewing both systems. Storage error: ${storageMessage}. Restore error: ${restoreMessage}`,
      );
    }

    const storageMessage = storageError instanceof Error ? storageError.message : String(storageError);
    throw new Error(
      `Storage deletion failed for "${metadata.file_path}". Its attachment record was restored; retry deletion after checking Storage. ${storageMessage}`,
    );
  }
}

export const REPORT_IMPORT_HEADERS = [
  'report_id',
  'register_number',
  'student_name',
  'project_title',
  'supervisor',
  'date',
  'batch',
  'type',
  'status',
] as const;

export type ReportImportHeader = (typeof REPORT_IMPORT_HEADERS)[number];
export type ReportImportRowInput = Partial<Record<ReportImportHeader, string>>;

export interface ReportImportPreviewRow {
  rowNumber: number;
  report_code: string;
  register_number: string;
  student_name: string;
  project_title: string;
  supervisor_name: string;
  report_date: string;
  batch: string;
  project_type: 'Internal' | 'External';
  status: 'Planned' | 'In Progress' | 'Completed';
  errors: string[];
}

export interface ReportImportRowResult {
  rowNumber: number;
  reportCode?: string;
  error?: string;
}

export interface BulkReportImportResult {
  totalRows: number;
  createdCount: number;
  failureCount: number;
  results: ReportImportRowResult[];
}

export function validateReportImportRows(
  rows: ReportImportRowInput[],
): ReportImportPreviewRow[] {
  const seenReportIds = new Set<string>();

  return rows.map((row, index) => {
    const errors: string[] = [];
    const rowNumber = index + 2;

    const report_code = row.report_id?.trim() ?? '';
    const register_number = row.register_number?.trim() ?? '';
    const student_name = row.student_name?.trim() ?? '';
    const project_title = row.project_title?.trim() ?? '';
    const supervisor_name = row.supervisor?.trim() ?? '';
    const report_date = row.date?.trim() ?? '';
    const batch = row.batch?.trim() ?? '';
    const project_type_raw = row.type?.trim() ?? '';
    const status_raw = row.status?.trim() ?? '';

    if (!report_code) {
      errors.push('Not imported: missing report_id');
    } else if (seenReportIds.has(report_code)) {
      errors.push(`Not imported: duplicate report_id "${report_code}" in CSV`);
    } else {
      seenReportIds.add(report_code);
    }

    if (!register_number) {
      errors.push('Not imported: missing register_number');
    }
    if (!student_name) {
      errors.push('Not imported: missing student_name');
    }
    if (!project_title) {
      errors.push('Not imported: missing project_title');
    }
    if (!supervisor_name) {
      errors.push('Not imported: missing supervisor');
    }
    if (!batch) {
      errors.push('Not imported: missing batch');
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(report_date)) {
      errors.push(
        `Not imported: invalid date "${report_date}" (expected YYYY-MM-DD)`,
      );
    }

    let project_type: 'Internal' | 'External' = 'Internal';
    if (project_type_raw === 'Internal' || project_type_raw === 'External') {
      project_type = project_type_raw;
    } else {
      errors.push(
        `Not imported: invalid type "${project_type_raw}" (allowed: Internal, External)`,
      );
    }

    let status: 'Planned' | 'In Progress' | 'Completed' = 'Planned';
    if (
      status_raw === 'Planned' ||
      status_raw === 'In Progress' ||
      status_raw === 'Completed'
    ) {
      status = status_raw;
    } else {
      errors.push(
        `Not imported: invalid status "${status_raw}" (allowed: Planned, In Progress, Completed)`,
      );
    }

    return {
      rowNumber,
      report_code,
      register_number,
      student_name,
      project_title,
      supervisor_name,
      report_date,
      batch,
      project_type,
      status,
      errors,
    };
  });
}

function formatSupabaseError(
  error: Error & { code?: string; details?: string; hint?: string },
): string {
  const { code, details, message } = error;

  if (code === '23505') {
    return `report_id "${details || message}" already exists.`;
  }

  if (code === '23514') {
    return `Check constraint violation: ${details || message}`;
  }

  if (code === '22P02') {
    return `Invalid date or number format: ${details || message}`;
  }

  if (code === '42501') {
    return `Permission denied: ${message}`;
  }

  return message || String(error);
}

export async function importReports(
  rows: ReportImportRowInput[],
): Promise<BulkReportImportResult> {
  const previewRows = validateReportImportRows(rows);

  const results: ReportImportRowResult[] = [];
  let createdCount = 0;

  for (const preview of previewRows) {
    if (preview.errors.length > 0) {
      results.push({
        rowNumber: preview.rowNumber,
        error: preview.errors[0],
      });
      continue;
    }

    try {
      await createReport({
        report_code: preview.report_code,
        batch: preview.batch,
        register_number: preview.register_number,
        student_name: preview.student_name,
        project_title: preview.project_title,
        supervisor_name: preview.supervisor_name,
        report_date: preview.report_date,
        project_type: preview.project_type,
        status: preview.status,
        file_path: null,
        file_name: null,
        file_size: null,
        file_type: null,
      });
      createdCount++;
      results.push({ rowNumber: preview.rowNumber, reportCode: preview.report_code });
    } catch (cause) {
      const err = cause as Error & {
        code?: string;
        details?: string;
        hint?: string;
      };
      results.push({
        rowNumber: preview.rowNumber,
        error: `Not imported: ${formatSupabaseError(err)}`,
      });
    }
  }

  return {
    totalRows: rows.length,
    createdCount,
    failureCount: rows.length - createdCount,
    results,
  };
}

export function parseReportImportCsv(csvText: string): ReportImportRowInput[] {
  const lines = parseCsvLines(csvText);
  if (lines.length === 0) return [];

  const headers = lines[0].map((h) => h.trim().toLowerCase());
  const headerMap: Record<string, number> = {};
  REPORT_IMPORT_HEADERS.forEach((h) => {
    const index = headers.indexOf(h);
    if (index !== -1) headerMap[h] = index;
  });

  return lines.slice(1).filter((cols) => cols.some((v) => v.trim() !== '')).map((cols) => {
    const row: ReportImportRowInput = {};
    REPORT_IMPORT_HEADERS.forEach((h) => {
      if (headerMap[h] !== undefined) row[h] = cols[headerMap[h]]?.trim();
    });
    return row;
  });
}

export function downloadReportImportTemplate(): void {
  const exampleRow = {
    report_id: 'CBR001',
    register_number: '12345',
    student_name: 'John Doe',
    project_title: 'My Project',
    supervisor: 'Dr. Smith',
    date: '2026-01-01',
    batch: '2022-2023',
    type: 'Internal',
    status: 'Planned',
  };
  const headers = [...REPORT_IMPORT_HEADERS];
  const content = buildCsv(headers, [headers.map((h) => exampleRow[h as keyof typeof exampleRow])]);
  downloadTextFile('report-import-template.csv', content);
}

/**
 * Replaces one existing PDF with a new PDF.
 *
 * The old PDF is deleted only after the new PDF metadata
 * has been successfully saved.
 */
export async function replaceReportFile(
  fileId: string,
  oldFilePath: string,
  reportId: string,
  file: File,
): Promise<ReportFile> {
  const uploadedFile = await uploadReportPdf(
    reportId,
    file,
  );

  let updatedFile: ReportFile;
  try {
    const { data, error } = await supabase
      .from(REPORT_FILES_TABLE)
      .update({
        file_path: uploadedFile.file_path,
        file_name: uploadedFile.file_name,
        file_size: uploadedFile.file_size,
        file_type: uploadedFile.file_type,
      })
      .eq('id', fileId)
      .select()
      .single();

    if (error) {
      throw error;
    }

    updatedFile = data;
  } catch (error) {
    try {
      await deleteReportPdf(uploadedFile.file_path);
    } catch (cleanupError) {
      const updateMessage = error instanceof Error ? error.message : String(error);
      const cleanupMessage = cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
      throw new Error(
        `Report metadata was not updated. The replacement file remains at "${uploadedFile.file_path}" because cleanup failed: ${cleanupMessage}. Original error: ${updateMessage}`,
      );
    }
    throw error;
  }

  if (oldFilePath.trim() && oldFilePath !== uploadedFile.file_path) {
    try {
      await deleteReportPdf(oldFilePath);
    } catch (cleanupError) {
      const message = cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
      throw new Error(
        `Replacement succeeded and the new attachment is active, but the previous file remains at "${oldFilePath}". Retry cleanup. ${message}`,
      );
    }
  }

  return updatedFile;
}
