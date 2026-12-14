import { supabase } from '../lib/supabase';

/* -------------------------------------------------------------------------- */
/* CONSTANTS                                                                  */
/* -------------------------------------------------------------------------- */

const LAB_MANUAL_FILES_BUCKET = 'lab-manual-files';

const MASTER_RECORDS_TABLE = 'lab_manual_master_records';
const STUDENT_RECORDS_TABLE = 'lab_manual_student_records';

async function cleanupFailedUpload(
  filePath: string,
  operationError: unknown,
): Promise<never> {
  const { error: cleanupError } = await supabase.storage
    .from(LAB_MANUAL_FILES_BUCKET)
    .remove([filePath]);

  if (cleanupError) {
    const operationMessage = operationError instanceof Error
      ? operationError.message
      : String(operationError);
    throw new Error(
      `The database did not save the uploaded PDF, and cleanup failed. The file may remain at "${filePath}". Database error: ${operationMessage}. Storage error: ${cleanupError.message}`,
    );
  }

  throw operationError;
}

async function restoreDeletedRecord(
  table: typeof MASTER_RECORDS_TABLE | typeof STUDENT_RECORDS_TABLE,
  record: Record<string, unknown>,
  filePath: string,
  storageError: { message: string },
): Promise<never> {
  const { error: restoreError } = await supabase
    .from(table)
    .insert(record);

  if (restoreError) {
    throw new Error(
      `Storage cleanup failed for "${filePath}" and the metadata record could not be restored. Review the record and file manually. Storage error: ${storageError.message}. Restore error: ${restoreError.message}`,
    );
  }

  throw new Error(
    `Storage cleanup failed for "${filePath}". Its metadata record was restored; verify the file and retry deletion. ${storageError.message}`,
  );
}

/* -------------------------------------------------------------------------- */
/* TYPES                                                                      */
/* -------------------------------------------------------------------------- */

export type LabManualStatus =
  | 'Planned'
  | 'In Progress'
  | 'Completed';

export type LabManualRecordType =
  | 'master'
  | 'student';

export interface LabManual {
  id: string;

  // Auto-generated
  serial_number: number;
  manual_id: string;

  // Manual details
  sem: string;
  subject_code: string;
  title: string;

  // Legacy URL fields
  master_record: string | null;
  student_record: string | null;

  // General Lab Manual PDF
  file_path: string | null;
  file_name: string | null;
  file_size: number | null;
  file_type: string | null;

  // Legacy single Master Record PDF fields
  master_record_file_path: string | null;
  master_record_file_name: string | null;
  master_record_file_size: number | null;
  master_record_file_type: string | null;

  // Legacy single Student Record PDF fields
  student_record_file_path: string | null;
  student_record_file_name: string | null;
  student_record_file_size: number | null;
  student_record_file_type: string | null;

  // Academic details
  regulation: string;
  batch: string;
  academic_year: string;
  faculty_in_charge: string;

  // Status
  status: LabManualStatus;

  // Timestamps
  created_at: string;
  updated_at: string;
}

/* -------------------------------------------------------------------------- */
/* CREATE / UPDATE INPUT                                                      */
/* -------------------------------------------------------------------------- */

export interface LabManualWriteInput {
  sem: string;
  subject_code: string;
  title: string;

  // Retained for compatibility with existing records/forms.
  master_record?: string | null;
  student_record?: string | null;

  regulation: string;
  batch: string;
  academic_year: string;
  faculty_in_charge: string;

  status: LabManualStatus;
}

/* -------------------------------------------------------------------------- */
/* PDF METADATA TYPES                                                         */
/* -------------------------------------------------------------------------- */

export interface LabManualPdfMetadata {
  file_path: string;
  file_name: string;
  file_size: number;
  file_type: string;
}

export interface LabManualMasterRecord {
  id: string;
  lab_manual_id: string;
  file_path: string;
  file_name: string;
  file_size: number;
  file_type: string;
  created_at: string;
}

export interface LabManualStudentRecord {
  id: string;
  lab_manual_id: string;
  file_path: string;
  file_name: string;
  file_size: number;
  file_type: string;
  created_at: string;
}

/* -------------------------------------------------------------------------- */
/* GET ALL LAB MANUALS                                                        */
/* -------------------------------------------------------------------------- */

export async function getLabManuals(): Promise<LabManual[]> {
  const { data, error } = await supabase
    .from('lab_manuals')
    .select('*')
    .order('serial_number', {
      ascending: true,
    });

  if (error) {
    throw error;
  }

  return data ?? [];
}

/* -------------------------------------------------------------------------- */
/* GET SINGLE LAB MANUAL                                                      */
/* -------------------------------------------------------------------------- */

export async function getLabManualById(
  id: string,
): Promise<LabManual | null> {
  const { data, error } = await supabase
    .from('lab_manuals')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data;
}

/* -------------------------------------------------------------------------- */
/* GET NEXT SERIAL NUMBER                                                     */
/* -------------------------------------------------------------------------- */

async function getNextSerialNumber(): Promise<number> {
  const { data, error } = await supabase
    .from('lab_manuals')
    .select('serial_number')
    .order('serial_number', {
      ascending: false,
    })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return (data?.serial_number ?? 0) + 1;
}

/* -------------------------------------------------------------------------- */
/* GENERATE MANUAL ID                                                         */
/* -------------------------------------------------------------------------- */

function generateManualId(serialNumber: number): string {
  return `CBL${String(serialNumber).padStart(4, '0')}`;
}

/* -------------------------------------------------------------------------- */
/* CREATE LAB MANUAL                                                          */
/* -------------------------------------------------------------------------- */

export async function createLabManual(
  manual: LabManualWriteInput,
): Promise<LabManual> {
  if (!manual.sem.trim()) {
    throw new Error('Semester is required.');
  }

  if (!manual.subject_code.trim()) {
    throw new Error('Subject Code is required.');
  }

  if (!manual.title.trim()) {
    throw new Error('Title is required.');
  }

  if (!manual.regulation.trim()) {
    throw new Error('Regulation is required.');
  }

  if (!manual.batch.trim()) {
    throw new Error('Batch is required.');
  }

  if (!manual.academic_year.trim()) {
    throw new Error('Academic Year is required.');
  }

  if (!manual.faculty_in_charge.trim()) {
    throw new Error('Faculty In-Charge is required.');
  }

  const serialNumber = await getNextSerialNumber();
  const manualId = generateManualId(serialNumber);

  const { data, error } = await supabase
    .from('lab_manuals')
    .insert({
      serial_number: serialNumber,
      manual_id: manualId,
      sem: manual.sem.trim(),
      subject_code: manual.subject_code.trim(),
      title: manual.title.trim(),

      // Legacy fields retained for compatibility.
      master_record: manual.master_record?.trim() || null,
      student_record: manual.student_record?.trim() || null,

      regulation: manual.regulation.trim(),
      batch: manual.batch.trim(),
      academic_year: manual.academic_year.trim(),
      faculty_in_charge: manual.faculty_in_charge.trim(),
      status: manual.status,
    })
    .select()
    .single();

  if (error) {
    throw error;
  }

  return data;
}

/* -------------------------------------------------------------------------- */
/* UPDATE LAB MANUAL                                                          */
/* -------------------------------------------------------------------------- */

export async function updateLabManual(
  id: string,
  manual: Partial<LabManualWriteInput>,
): Promise<LabManual> {
  const updateData: Record<string, unknown> = {};

  if (manual.sem !== undefined) {
    if (!manual.sem.trim()) {
      throw new Error('Semester is required.');
    }

    updateData.sem = manual.sem.trim();
  }

  if (manual.subject_code !== undefined) {
    if (!manual.subject_code.trim()) {
      throw new Error('Subject Code is required.');
    }

    updateData.subject_code = manual.subject_code.trim();
  }

  if (manual.title !== undefined) {
    if (!manual.title.trim()) {
      throw new Error('Title is required.');
    }

    updateData.title = manual.title.trim();
  }

  // Legacy fields retained for compatibility.
  if (manual.master_record !== undefined) {
    updateData.master_record =
      manual.master_record?.trim() || null;
  }

  if (manual.student_record !== undefined) {
    updateData.student_record =
      manual.student_record?.trim() || null;
  }

  if (manual.regulation !== undefined) {
    if (!manual.regulation.trim()) {
      throw new Error('Regulation is required.');
    }

    updateData.regulation = manual.regulation.trim();
  }

  if (manual.batch !== undefined) {
    if (!manual.batch.trim()) {
      throw new Error('Batch is required.');
    }

    updateData.batch = manual.batch.trim();
  }

  if (manual.academic_year !== undefined) {
    if (!manual.academic_year.trim()) {
      throw new Error('Academic Year is required.');
    }

    updateData.academic_year = manual.academic_year.trim();
  }

  if (manual.faculty_in_charge !== undefined) {
    if (!manual.faculty_in_charge.trim()) {
      throw new Error('Faculty In-Charge is required.');
    }

    updateData.faculty_in_charge =
      manual.faculty_in_charge.trim();
  }

  if (manual.status !== undefined) {
    updateData.status = manual.status;
  }

  updateData.updated_at = new Date().toISOString();

  const { data, error } = await supabase
    .from('lab_manuals')
    .update(updateData)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    throw error;
  }

  return data;
}

/* -------------------------------------------------------------------------- */
/* DELETE LAB MANUAL                                                          */
/* -------------------------------------------------------------------------- */

export async function deleteLabManual(
  id: string,
): Promise<void> {
  const { data: manual, error: fetchError } = await supabase
    .from('lab_manuals')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (fetchError) {
    throw fetchError;
  }

  if (!manual) {
    throw new Error('The lab manual no longer exists. Refresh and retry.');
  }

  const {
    data: masterRecords,
    error: masterRecordsError,
  } = await supabase
    .from(MASTER_RECORDS_TABLE)
    .select('*')
    .eq('lab_manual_id', id);

  if (masterRecordsError) {
    throw masterRecordsError;
  }

  const {
    data: studentRecords,
    error: studentRecordsError,
  } = await supabase
    .from(STUDENT_RECORDS_TABLE)
    .select('*')
    .eq('lab_manual_id', id);

  if (studentRecordsError) {
    throw studentRecordsError;
  }

  const filePaths = [
    manual.file_path,
    manual.master_record_file_path,
    manual.student_record_file_path,

    ...(masterRecords ?? []).map(
      (record) => record.file_path,
    ),

    ...(studentRecords ?? []).map(
      (record) => record.file_path,
    ),
  ].filter(
    (filePath): filePath is string => Boolean(filePath),
  );

  const uniqueFilePaths = [...new Set(filePaths)];

  const { data: deletedRows, error: deleteError } = await supabase
    .from('lab_manuals')
    .delete()
    .eq('id', id)
    .select('id');

  if (deleteError) {
    throw deleteError;
  }

  if (!deletedRows?.length) {
    throw new Error('The lab manual record was not deleted. Refresh and retry.');
  }

  if (uniqueFilePaths.length === 0) return;

  const { error: storageError } = await supabase.storage
    .from(LAB_MANUAL_FILES_BUCKET)
    .remove(uniqueFilePaths);

  if (storageError) {
    try {
      const { error: restoreManualError } = await supabase
        .from('lab_manuals')
        .insert(manual);

      if (restoreManualError) throw restoreManualError;

      if (masterRecords?.length) {
        const { error: restoreMasterError } = await supabase
          .from(MASTER_RECORDS_TABLE)
          .insert(masterRecords);
        if (restoreMasterError) throw restoreMasterError;
      }

      if (studentRecords?.length) {
        const { error: restoreStudentError } = await supabase
          .from(STUDENT_RECORDS_TABLE)
          .insert(studentRecords);
        if (restoreStudentError) throw restoreStudentError;
      }
    } catch (restoreError) {
      const storageMessage = storageError.message;
      const restoreMessage = restoreError instanceof Error ? restoreError.message : String(restoreError);
      throw new Error(
        `Storage cleanup failed and lab-manual metadata could not be fully restored. Review these file paths: ${uniqueFilePaths.join(', ')}. Storage error: ${storageMessage}. Restore error: ${restoreMessage}`,
      );
    }

    throw new Error(
      `Storage cleanup failed. Lab-manual metadata was restored so the files remain discoverable; Storage may have removed some files before reporting the failure. Review and retry cleanup for: ${uniqueFilePaths.join(', ')}. ${storageError.message}`,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* SEARCH LAB MANUALS                                                         */
/* -------------------------------------------------------------------------- */

export async function searchLabManuals(
  query: string,
): Promise<LabManual[]> {
  const search = query.trim();

  if (!search) {
    return getLabManuals();
  }

  const { data, error } = await supabase
    .from('lab_manuals')
    .select('*')
    .or(
      [
        `manual_id.ilike.%${search}%`,
        `sem.ilike.%${search}%`,
        `subject_code.ilike.%${search}%`,
        `title.ilike.%${search}%`,
        `regulation.ilike.%${search}%`,
        `batch.ilike.%${search}%`,
        `academic_year.ilike.%${search}%`,
        `faculty_in_charge.ilike.%${search}%`,
        `status.ilike.%${search}%`,
      ].join(','),
    )
    .order('serial_number', {
      ascending: true,
    });

  if (error) {
    throw error;
  }

  return data ?? [];
}

/* -------------------------------------------------------------------------- */
/* PDF VALIDATION                                                             */
/* -------------------------------------------------------------------------- */

function sanitizeFileName(fileName: string): string {
  return fileName
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_');
}

function validatePdfFile(file: File): void {
  const maxFileSize = 10 * 1024 * 1024;

  const isPdfByName = file.name
    .toLowerCase()
    .endsWith('.pdf');

  const isPdfByType =
    file.type === '' ||
    file.type === 'application/pdf';

  if (!isPdfByName || !isPdfByType) {
    throw new Error('Only PDF files are allowed.');
  }

  if (file.size === 0) {
    throw new Error('The selected PDF file is empty.');
  }

  if (file.size > maxFileSize) {
    throw new Error(
      'The PDF file must be smaller than 10 MB.',
    );
  }
}

/* -------------------------------------------------------------------------- */
/* GET RECORD PDF COLUMN NAMES                                                */
/* -------------------------------------------------------------------------- */

function getRecordPdfColumns(
  recordType: LabManualRecordType,
): {
  pathColumn: string;
  nameColumn: string;
  sizeColumn: string;
  typeColumn: string;
} {
  if (recordType === 'master') {
    return {
      pathColumn: 'master_record_file_path',
      nameColumn: 'master_record_file_name',
      sizeColumn: 'master_record_file_size',
      typeColumn: 'master_record_file_type',
    };
  }

  return {
    pathColumn: 'student_record_file_path',
    nameColumn: 'student_record_file_name',
    sizeColumn: 'student_record_file_size',
    typeColumn: 'student_record_file_type',
  };
}

/* -------------------------------------------------------------------------- */
/* UPLOAD GENERAL LAB MANUAL PDF                                              */
/* -------------------------------------------------------------------------- */

export async function uploadLabManualPdf(
  manualId: string,
  file: File,
): Promise<LabManualPdfMetadata> {
  validatePdfFile(file);

  const safeFileName = sanitizeFileName(file.name);
  const filePath =
    `${manualId}/${crypto.randomUUID()}-${safeFileName}`;

  const fileMetadata: LabManualPdfMetadata = {
    file_path: filePath,
    file_name: file.name,
    file_size: file.size,
    file_type: 'application/pdf',
  };

  const { error: uploadError } = await supabase.storage
    .from(LAB_MANUAL_FILES_BUCKET)
    .upload(filePath, file, {
      cacheControl: '3600',
      contentType: 'application/pdf',
      upsert: false,
    });

  if (uploadError) {
    throw uploadError;
  }

  const { error: updateError } = await supabase
    .from('lab_manuals')
    .update({
      file_path: fileMetadata.file_path,
      file_name: fileMetadata.file_name,
      file_size: fileMetadata.file_size,
      file_type: fileMetadata.file_type,
      updated_at: new Date().toISOString(),
    })
    .eq('id', manualId);

  if (updateError) {
    await cleanupFailedUpload(filePath, updateError);
  }

  return fileMetadata;
}

/* -------------------------------------------------------------------------- */
/* UPLOAD SINGLE LEGACY STUDENT RECORD PDF                                    */
/* -------------------------------------------------------------------------- */

/**
 * Legacy function retained for compatibility with older code.
 *
 * For multiple Student Record PDFs, use uploadStudentRecordPdf()
 * from the multiple-record implementation below.
 */
export async function uploadLegacyStudentRecordPdf(
  manualId: string,
  file: File,
): Promise<LabManualPdfMetadata> {
  validatePdfFile(file);

  const safeFileName = sanitizeFileName(file.name);
  const filePath =
    `${manualId}/student-legacy/${crypto.randomUUID()}-${safeFileName}`;

  const fileMetadata: LabManualPdfMetadata = {
    file_path: filePath,
    file_name: file.name,
    file_size: file.size,
    file_type: 'application/pdf',
  };

  const { error: uploadError } = await supabase.storage
    .from(LAB_MANUAL_FILES_BUCKET)
    .upload(filePath, file, {
      cacheControl: '3600',
      contentType: 'application/pdf',
      upsert: false,
    });

  if (uploadError) {
    throw uploadError;
  }

  const { error: updateError } = await supabase
    .from('lab_manuals')
    .update({
      student_record_file_path: fileMetadata.file_path,
      student_record_file_name: fileMetadata.file_name,
      student_record_file_size: fileMetadata.file_size,
      student_record_file_type: fileMetadata.file_type,
      updated_at: new Date().toISOString(),
    })
    .eq('id', manualId);

  if (updateError) {
    await cleanupFailedUpload(filePath, updateError);
  }

  return fileMetadata;
}

/* -------------------------------------------------------------------------- */
/* MULTIPLE MASTER RECORD PDFs                                                */
/* -------------------------------------------------------------------------- */

/**
 * Uploads one additional Master Record PDF.
 *
 * Every uploaded file creates a separate row in
 * lab_manual_master_records.
 */
export async function uploadMasterRecordPdf(
  manualId: string,
  file: File,
): Promise<LabManualMasterRecord> {
  validatePdfFile(file);

  const safeFileName = sanitizeFileName(file.name);
  const filePath =
    `${manualId}/master/${crypto.randomUUID()}-${safeFileName}`;

  const { error: uploadError } = await supabase.storage
    .from(LAB_MANUAL_FILES_BUCKET)
    .upload(filePath, file, {
      cacheControl: '3600',
      contentType: 'application/pdf',
      upsert: false,
    });

  if (uploadError) {
    throw uploadError;
  }

  const { data, error: insertError } = await supabase
    .from(MASTER_RECORDS_TABLE)
    .insert({
      lab_manual_id: manualId,
      file_path: filePath,
      file_name: file.name,
      file_size: file.size,
      file_type: 'application/pdf',
    })
    .select()
    .single();

  if (insertError) {
    await cleanupFailedUpload(filePath, insertError);
  }

  return data;
}

/* -------------------------------------------------------------------------- */
/* GET MASTER RECORD PDFs                                                     */
/* -------------------------------------------------------------------------- */

export async function getMasterRecordPdfs(
  manualId: string,
): Promise<LabManualMasterRecord[]> {
  const { data, error } = await supabase
    .from(MASTER_RECORDS_TABLE)
    .select('*')
    .eq('lab_manual_id', manualId)
    .order('created_at', {
      ascending: true,
    });

  if (error) {
    throw error;
  }

  return data ?? [];
}

/* -------------------------------------------------------------------------- */
/* DELETE ONE MASTER RECORD PDF                                               */
/* -------------------------------------------------------------------------- */

export async function deleteMasterRecordPdf(
  recordId: string,
  filePath: string,
): Promise<void> {
  const { data: record, error: lookupError } = await supabase
    .from(MASTER_RECORDS_TABLE)
    .select('*')
    .eq('id', recordId)
    .maybeSingle();

  if (lookupError) throw lookupError;

  if (!record) {
    const { error: cleanupError } = await supabase.storage
      .from(LAB_MANUAL_FILES_BUCKET)
      .remove([filePath]);
    if (cleanupError) {
      throw new Error(`Master-record metadata is missing and Storage cleanup failed for "${filePath}": ${cleanupError.message}`);
    }
    return;
  }

  if (record.file_path !== filePath) {
    throw new Error('The Master Record file changed. Refresh the list and retry.');
  }

  const { data: deletedRows, error: deleteError } = await supabase
    .from(MASTER_RECORDS_TABLE)
    .delete()
    .eq('id', recordId)
    .select('id');

  if (deleteError) {
    throw deleteError;
  }

  if (!deletedRows?.length) {
    throw new Error('The Master Record metadata was not deleted. Refresh and retry.');
  }

  const { error: storageError } = await supabase.storage
    .from(LAB_MANUAL_FILES_BUCKET)
    .remove([filePath]);

  if (storageError) {
    await restoreDeletedRecord(
      MASTER_RECORDS_TABLE,
      record as Record<string, unknown>,
      filePath,
      storageError,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* MULTIPLE STUDENT RECORD PDFs                                               */
/* -------------------------------------------------------------------------- */

/**
 * Uploads one additional Student Record PDF.
 *
 * Every uploaded file creates a separate row in
 * lab_manual_student_records.
 */
export async function uploadStudentRecordPdf(
  manualId: string,
  file: File,
): Promise<LabManualStudentRecord> {
  validatePdfFile(file);

  const safeFileName = sanitizeFileName(file.name);
  const filePath =
    `${manualId}/student/${crypto.randomUUID()}-${safeFileName}`;

  const { error: uploadError } = await supabase.storage
    .from(LAB_MANUAL_FILES_BUCKET)
    .upload(filePath, file, {
      cacheControl: '3600',
      contentType: 'application/pdf',
      upsert: false,
    });

  if (uploadError) {
    throw uploadError;
  }

  const { data, error: insertError } = await supabase
    .from(STUDENT_RECORDS_TABLE)
    .insert({
      lab_manual_id: manualId,
      file_path: filePath,
      file_name: file.name,
      file_size: file.size,
      file_type: 'application/pdf',
    })
    .select()
    .single();

  if (insertError) {
    await cleanupFailedUpload(filePath, insertError);
  }

  return data;
}

/* -------------------------------------------------------------------------- */
/* GET STUDENT RECORD PDFs                                                    */
/* -------------------------------------------------------------------------- */

export async function getStudentRecordPdfs(
  manualId: string,
): Promise<LabManualStudentRecord[]> {
  const { data, error } = await supabase
    .from(STUDENT_RECORDS_TABLE)
    .select('*')
    .eq('lab_manual_id', manualId)
    .order('created_at', {
      ascending: true,
    });

  if (error) {
    throw error;
  }

  return data ?? [];
}

/* -------------------------------------------------------------------------- */
/* DELETE ONE STUDENT RECORD PDF                                              */
/* -------------------------------------------------------------------------- */

export async function deleteStudentRecordPdf(
  recordId: string,
  filePath: string,
): Promise<void> {
  const { data: record, error: lookupError } = await supabase
    .from(STUDENT_RECORDS_TABLE)
    .select('*')
    .eq('id', recordId)
    .maybeSingle();

  if (lookupError) throw lookupError;

  if (!record) {
    const { error: cleanupError } = await supabase.storage
      .from(LAB_MANUAL_FILES_BUCKET)
      .remove([filePath]);
    if (cleanupError) {
      throw new Error(`Student-record metadata is missing and Storage cleanup failed for "${filePath}": ${cleanupError.message}`);
    }
    return;
  }

  if (record.file_path !== filePath) {
    throw new Error('The Student Record file changed. Refresh the list and retry.');
  }

  const { data: deletedRows, error: deleteError } = await supabase
    .from(STUDENT_RECORDS_TABLE)
    .delete()
    .eq('id', recordId)
    .select('id');

  if (deleteError) {
    throw deleteError;
  }

  if (!deletedRows?.length) {
    throw new Error('The Student Record metadata was not deleted. Refresh and retry.');
  }

  const { error: storageError } = await supabase.storage
    .from(LAB_MANUAL_FILES_BUCKET)
    .remove([filePath]);

  if (storageError) {
    await restoreDeletedRecord(
      STUDENT_RECORDS_TABLE,
      record as Record<string, unknown>,
      filePath,
      storageError,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* DELETE PDF FROM STORAGE                                                    */
/* -------------------------------------------------------------------------- */

export async function deleteLabManualPdf(
  filePath: string,
): Promise<void> {
  const { error } = await supabase.storage
    .from(LAB_MANUAL_FILES_BUCKET)
    .remove([filePath]);

  if (error) {
    throw error;
  }
}

/** Clears the database reference first and restores it if Storage deletion fails. */
export async function deleteLabManualPdfAndClearMetadata(
  manualId: string,
  filePath: string,
): Promise<void> {
  const { data: metadata, error: lookupError } = await supabase
    .from('lab_manuals')
    .select('file_path, file_name, file_size, file_type')
    .eq('id', manualId)
    .maybeSingle();

  if (lookupError) throw lookupError;
  if (!metadata) throw new Error('The lab manual no longer exists. Refresh and retry.');
  if (metadata.file_path !== filePath) {
    throw new Error('The lab-manual PDF changed. Refresh and retry deletion.');
  }

  const { data: updatedRows, error: clearError } = await supabase
    .from('lab_manuals')
    .update({
      file_path: null,
      file_name: null,
      file_size: null,
      file_type: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', manualId)
    .select('id');

  if (clearError) throw clearError;
  if (!updatedRows?.length) {
    throw new Error('The PDF reference was not cleared. Refresh and retry.');
  }

  const { error: storageError } = await supabase.storage
    .from(LAB_MANUAL_FILES_BUCKET)
    .remove([filePath]);

  if (storageError) {
    const { error: restoreError } = await supabase
      .from('lab_manuals')
      .update({
        ...metadata,
        updated_at: new Date().toISOString(),
      })
      .eq('id', manualId);

    if (restoreError) {
      throw new Error(
        `Storage cleanup failed for "${filePath}" and the database reference could not be restored. Review the lab manual and file manually. Storage error: ${storageError.message}. Restore error: ${restoreError.message}`,
      );
    }

    throw new Error(
      `Storage cleanup failed for "${filePath}". The database reference was restored; verify the file and retry deletion. ${storageError.message}`,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* GET SIGNED URL FOR GENERAL LAB MANUAL PDF                                  */
/* -------------------------------------------------------------------------- */

export async function getLabManualPdfUrl(
  filePath: string,
  expiresInSeconds = 300,
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(LAB_MANUAL_FILES_BUCKET)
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
/* GET SIGNED URL FOR MASTER/STUDENT RECORD PDF                               */
/* -------------------------------------------------------------------------- */

export async function getLabManualRecordPdfUrl(
  filePath: string,
  expiresInSeconds = 300,
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(LAB_MANUAL_FILES_BUCKET)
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
/* CLEAR GENERAL LAB MANUAL PDF METADATA                                      */
/* -------------------------------------------------------------------------- */

export async function clearLabManualPdfMetadata(
  id: string,
): Promise<void> {
  const { error } = await supabase
    .from('lab_manuals')
    .update({
      file_path: null,
      file_name: null,
      file_size: null,
      file_type: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);

  if (error) {
    throw error;
  }
}

/* -------------------------------------------------------------------------- */
/* LEGACY MASTER/STUDENT METADATA CLEAR FUNCTION                              */
/* -------------------------------------------------------------------------- */

/**
 * Retained for compatibility with older code.
 *
 * For multiple Master Record PDFs, use deleteMasterRecordPdf().
 * For multiple Student Record PDFs, use deleteStudentRecordPdf().
 */
export async function clearLabManualRecordPdfMetadata(
  id: string,
  recordType: LabManualRecordType,
): Promise<void> {
  const columns = getRecordPdfColumns(recordType);

  const { error } = await supabase
    .from('lab_manuals')
    .update({
      [columns.pathColumn]: null,
      [columns.nameColumn]: null,
      [columns.sizeColumn]: null,
      [columns.typeColumn]: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);

  if (error) {
    throw error;
  }
}

/* -------------------------------------------------------------------------- */
/* LEGACY MASTER RECORD CLEAR WRAPPER                                         */
/* -------------------------------------------------------------------------- */

export async function clearMasterRecordPdfMetadata(
  id: string,
): Promise<void> {
  return clearLabManualRecordPdfMetadata(
    id,
    'master',
  );
}

/* -------------------------------------------------------------------------- */
/* LEGACY STUDENT RECORD CLEAR WRAPPER                                        */
/* -------------------------------------------------------------------------- */

export async function clearStudentRecordPdfMetadata(
  id: string,
): Promise<void> {
  return clearLabManualRecordPdfMetadata(
    id,
    'student',
  );
}
