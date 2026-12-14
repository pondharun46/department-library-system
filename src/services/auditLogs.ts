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

export const MAX_AUDIT_LOG_EXPORT_ROWS = 10000;

const AUDIT_LOG_EXPORT_PAGE_SIZE = 1000;

/** Minimal structural type for Supabase audit-log query builders. */
interface FilterableAuditLogQuery {
  ilike(column: string, pattern: string): FilterableAuditLogQuery;
  eq(column: string, value: string): FilterableAuditLogQuery;
}

function applyAuditLogFilters<Q extends FilterableAuditLogQuery>(
  query: Q,
  filters: AuditLogFilters,
): Q {
  let filtered: FilterableAuditLogQuery = query;

  if (filters.action) {
    filtered = filtered.ilike('action', `%${filters.action}%`);
  }

  if (filters.entity_type) {
    filtered = filtered.ilike('entity_type', `%${filters.entity_type}%`);
  }

  if (filters.user_id) {
    filtered = filtered.eq('user_id', filters.user_id);
  }

  return filtered as Q;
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

  countQuery = applyAuditLogFilters(countQuery, filters);

  const { error: countError, count } = await countQuery;

  if (countError) {
    throw new Error(countError.message || 'Unable to count audit logs.');
  }

  let dataQuery = supabase
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .range(from, to);

  dataQuery = applyAuditLogFilters(dataQuery, filters);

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

/**
 * Fetches every audit log matching `filters` (newest first), paging through
 * the table in batches of AUDIT_LOG_EXPORT_PAGE_SIZE. Intended for CSV
 * export; results are capped at MAX_AUDIT_LOG_EXPORT_ROWS so a broad export
 * cannot pull an unbounded result set into the browser.
 */
export async function getAllAuditLogs(
  filters: AuditLogFilters = {},
  maxRows: number = MAX_AUDIT_LOG_EXPORT_ROWS,
): Promise<AuditLog[]> {
  const logs: AuditLog[] = [];

  for (
    let from = 0;
    logs.length < maxRows;
    from += AUDIT_LOG_EXPORT_PAGE_SIZE
  ) {
    const pageSize = Math.min(
      AUDIT_LOG_EXPORT_PAGE_SIZE,
      maxRows - logs.length,
    );
    const to = from + pageSize - 1;

    const baseQuery = supabase
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .range(from, to);

    const { data, error } = await applyAuditLogFilters(baseQuery, filters);

    if (error) {
      throw new Error(
        error.message || 'Unable to load audit logs for export.',
      );
    }

    const pageLogs = (data ?? []) as AuditLog[];
    logs.push(...pageLogs);

    if (pageLogs.length < pageSize) {
      break;
    }
  }

  return logs;
}