import { supabase } from '@/lib/supabase';

export interface Fine {
  id: string;
  loan_id: string;
  member_id: string;
  amount: number;
  reason: string;
  status: string;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export async function getFines(): Promise<Fine[]> {
  const { data, error } = await supabase
    .from('fines')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message || 'Unable to load fines.');
  }

  return (data ?? []) as Fine[];
}

export async function getPendingFines(): Promise<Fine[]> {
  const { data, error } = await supabase
    .from('fines')
    .select('*')
    .eq('status', 'pending')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message || 'Unable to load pending fines.');
  }

  return (data ?? []) as Fine[];
}

export async function markFineAsPaid(fineId: string): Promise<boolean> {
  const { error } = await supabase
    .from('fines')
    .update({
      status: 'paid',
      paid_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', fineId);

  if (error) {
    throw new Error(error.message || 'Unable to mark fine as paid.');
  }

  return true;
}
