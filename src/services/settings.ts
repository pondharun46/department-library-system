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

export const DEFAULT_SETTINGS: LibrarySettings = {
  id: 1,
  loan_duration_days: 14,
  max_renewals: 2,
  student_borrow_limit: 5,
  faculty_borrow_limit: 10,
  fine_per_day: 1,
  max_fine: 50,
  reminder_days_before_due: 3,
  reservation_expiry_days: 7,
  block_borrowing_on_max_fine: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

export async function getLibrarySettings(): Promise<LibrarySettings> {
  const { data, error } = await supabase
    .from('library_settings')
    .select('*')
    .eq('id', 1)
    .single();

  if (error) {
    // If not found, return default settings instead of throwing
    if (error.code === 'PGRST116') {
      return DEFAULT_SETTINGS;
    }
    throw new Error(
      error.message || 'Unable to load library settings.'
    );
  }

  if (!data) {
    return DEFAULT_SETTINGS;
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
