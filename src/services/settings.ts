import { supabase } from '@/lib/supabase';

export interface LibrarySettings {
  id: number;
  loan_duration_days: number;
  max_renewals: number;
  student_borrow_limit: number;
  faculty_borrow_limit: number;
  fine_per_day: number;
  max_fine: number;
  reminder_days_before_due: number;
  reservation_expiry_days: number;
  block_borrowing_on_max_fine: boolean;
  created_at: string;
  updated_at: string;
}

export type LibrarySettingsUpdate = Partial<
  Omit<LibrarySettings, 'id' | 'created_at' | 'updated_at'>
>;

export async function getLibrarySettings(): Promise<LibrarySettings> {
  const { data, error } = await supabase
    .from('library_settings')
    .select('*')
    .eq('id', 1)
    .single();

  if (error) {
    throw new Error(
      error.message || 'Unable to load library settings.'
    );
  }

  if (!data) {
    throw new Error('Library settings were not found.');
  }

  return data as LibrarySettings;
}

export async function updateLibrarySettings(
  settings: LibrarySettingsUpdate
): Promise<LibrarySettings> {
  const { data, error } = await supabase
    .from('library_settings')
    .update(settings)
    .eq('id', 1)
    .select('*')
    .single();

  if (error) {
    throw new Error(
      error.message || 'Unable to update library settings.'
    );
  }

  if (!data) {
    throw new Error('Library settings were not updated.');
  }

  return data as LibrarySettings;
}
