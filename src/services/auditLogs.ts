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

export interface AuditLogFilters {
  action?: string | null;
  entity_type?: string | null;
  user_id?: string | null;
}

export interface PaginatedAuditLogs {
  logs: AuditLog[];
  total: number;
  page: number;
  pageSize: number;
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

export async function getAuditLogs(
  filters: AuditLogFilters = {},
  page = 1,
  pageSize = 50,
): Promise<PaginatedAuditLogs> {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let countQuery = supabase
    .from('audit_logs')
    .select('*', { count: 'exact', head: true })
    .order('created_at', { ascending: false });

  if (filters.action) {
    countQuery = countQuery.ilike('action', `%${filters.action}%`);
  }

  if (filters.entity_type) {
    countQuery = countQuery.ilike('entity_type', `%${filters.entity_type}%`);
  }

  if (filters.user_id) {
    countQuery = countQuery.eq('user_id', filters.user_id);
  }

  const { error: countError, count } = await countQuery;

  if (countError) {
    throw new Error(countError.message || 'Unable to count audit logs.');
  }

  let dataQuery = supabase
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .range(from, to);

  if (filters.action) {
    dataQuery = dataQuery.ilike('action', `%${filters.action}%`);
  }

  if (filters.entity_type) {
    dataQuery = dataQuery.ilike('entity_type', `%${filters.entity_type}%`);
  }

  if (filters.user_id) {
    dataQuery = dataQuery.eq('user_id', filters.user_id);
  }

  const { data, error } = await dataQuery;

  if (error) {
    throw new Error(error.message || 'Unable to load audit logs.');
  }

  return {
    logs: (data ?? []) as AuditLog[],
    total: count ?? 0,
    page,
    pageSize,
  };
}