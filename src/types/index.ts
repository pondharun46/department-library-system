// Shared domain types for the library management system.

export type RoleId = 'admin' | 'hod' | 'librarian' | 'staff' | 'faculty' | 'student';

export type ViewId =
  | 'dashboard'
  | 'books'
  | 'members'
  | 'issue-return'
  | 'reservations'
  | 'fines'
  | 'notifications'
  | 'reports'
  | 'settings';

export interface NavItem {
  id: ViewId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export interface DashboardStat {
  id: 'total' | 'available' | 'issued' | 'overdue';
  label: string;
  value: number;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: 'primary' | 'success' | 'accent' | 'error';
}

export interface ActivityEntry {
  id: string;
  type: 'issue' | 'return' | 'reservation' | 'fine' | 'acquisition';
  title: string;
  detail: string;
  timestamp: string;
}

export interface QuickAction {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  target: ViewId;
}

// ── Database entity types ────────────────────────────────────

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  department: string | null;
  role: RoleId;
  register_number: string | null;
  employee_id: string | null;
  avatar_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Role {
  id: string;
  name: RoleId;
  description: string | null;
  created_at: string;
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
