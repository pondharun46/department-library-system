import { supabase } from '@/lib/supabase';

export interface CreateAuditLogInput {
  action: string;
  entity_type?: string | null;
  entity_id?: string | null;
  details?: Record<string, unknown> | null;
}

export interface AuditLog {
  id: string;
  user_id: string;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

export async function createAuditLog(
  input: CreateAuditLogInput,
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return;
  }

  const { error } = await supabase
    .from('audit_logs')
    .insert({
      user_id: user.id,
      action: input.action,
      entity_type: input.entity_type ?? null,
      entity_id: input.entity_id ?? null,
      details: input.details ?? null,
    });

  if (error) {
    console.error('Failed to create audit log:', error);
  }
}

export async function getAuditLogs(): Promise<AuditLog[]> {
  const { data, error } = await supabase
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    throw new Error(
      error.message || 'Unable to load audit logs.',
    );
  }

  return (data ?? []) as AuditLog[];
}