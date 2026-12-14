import { supabase } from '../lib/supabase';
import type { Report } from '../types';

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
