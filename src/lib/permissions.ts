import { navItems } from '@/lib/navigation';
import type { NavItem, RoleId, ViewId } from '@/types';

/**
 * Role-based access control utilities.
 * Single source of truth for which views each role can access.
 */

const rolePermissions: Record<RoleId, ViewId[]> = {
  admin: [
    'dashboard',
    'books',
    'members',
    'issue-return',
    'reservations',
    'fines',
    'notifications',
    'reports',
    'settings',
  ],
  hod: ['dashboard', 'reports'],
  librarian: [
    'dashboard',
    'books',
    'members',
    'issue-return',
    'reservations',
    'fines',
    'reports',
  ],
  staff: ['dashboard', 'books', 'members', 'issue-return'],
  faculty: ['dashboard', 'books', 'reservations', 'fines'],
  student: ['dashboard', 'books', 'reservations', 'fines'],
};

export function canAccessView(role: RoleId, view: ViewId): boolean {
  return rolePermissions[role]?.includes(view) ?? false;
}

export function getAllowedViews(role: RoleId): ViewId[] {
  return rolePermissions[role] ?? [];
}

export function getAllowedNavItems(role: RoleId): NavItem[] {
  const allowed = new Set(getAllowedViews(role));
  return navItems.filter((item) => allowed.has(item.id));
}

export function getRoleLabel(role: RoleId): string {
  const labels: Record<RoleId, string> = {
    admin: 'Administrator',
    hod: 'Head of Department',
    librarian: 'Librarian',
    staff: 'Library Staff',
    faculty: 'Faculty',
    student: 'Student',
  };
  return labels[role] ?? role;
}

export function getRoleDescription(role: RoleId): string {
  const descriptions: Record<RoleId, string> = {
    admin: 'Full system access with administrative privileges.',
    hod: 'Department-level oversight, dashboards, and reports.',
    librarian: 'Library operations — books, members, circulation, and reports.',
    staff: 'Assist with library operations, issue/return, and member lookup.',
    faculty: 'Search books, borrow, renew, reserve, and view your history.',
    student: 'Search books, borrow, renew, reserve, and view your history.',
  };
  return descriptions[role] ?? '';
}

