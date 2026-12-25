import { navItems } from '@/lib/navigation';
import type { NavItem, RoleId, ViewId } from '@/types';

/**
 * Role-based access control utilities.
 *
 * This controls frontend navigation and view access.
 * Database RLS and server-side RPC/Edge Function checks
 * remain the final security boundary.
 *
 * Administrator:
 * - Full system access.
 *
 * HOD:
 * - Dashboard
 * - Reports
 * - Lab manuals
 *
 * Librarian:
  * - Books
  * - Members
  * - Circulation
  * - Reservations
  * - Fines
  * - Overdue Books
  * - Reports
  * - Lab manuals
 *
 * Staff:
  * - Dashboard
  * - Books
  * - Reports
  * - Lab manuals
  * - Reservations
  * - Fines
  * - My Loans (self-service)
  * - Notifications
 *
 * Faculty:
 * - Dashboard
 * - Books
 * - Reports
 * - Lab manuals
 * - Reservations
 * - Fines
 * - My Loans (self-service)
 * - Notifications
 *
 * Student:
 * - Dashboard
 * - Books
 * - Reports
 * - Lab manuals
 * - Reservations
 * - Fines
 * - Overdue Books
 * - My Loans (self-service)
 * - Notifications
 */

const rolePermissions: Record<RoleId, ViewId[]> = {
  admin: [
    'dashboard',
    'books',
    'reports',
    'lab-manual',
    'members',
    'issue-return',
    'reservations',
    'fines',
    'overdue-books',
    'notifications',
    'settings',
    'audit-logs',
  ],

  hod: [
    'dashboard',
    'books',
    'reports',
    'lab-manual',
    'reservations',
    'fines',
    'my-loans',
    'notifications',
    'members',
  ],

  librarian: [
    'dashboard',
    'books',
    'reports',
    'lab-manual',
    'members',
    'issue-return',
    'reservations',
    'fines',
    'overdue-books',
    'my-loans',
    'notifications',
  ],

  staff: [
    'dashboard',
    'books',
    'reports',
    'lab-manual',
    'reservations',
    'fines',
    'my-loans',
    'notifications',
    'issue-return',
    'overdue-books',
  ],

  faculty: [
    'dashboard',
    'books',
    'reports',
    'lab-manual',
    'reservations',
    'fines',
    'my-loans',
    'notifications',
  ],

  student: [
    'dashboard',
    'books',
    'reports',
    'lab-manual',
    'reservations',
    'fines',
    'overdue-books',
    'my-loans',
    'notifications',
  ],
};

export function canAccessView(
  role: RoleId,
  view: ViewId,
): boolean {
  return (
    rolePermissions[role]?.includes(view) ?? false
  );
}

/**
 * Only Administrator and Librarian can manage
 * books and physical copies.
 *
 * Staff is intentionally excluded because the backend
 * no longer permits Staff catalog management.
 */
export function canManageBooks(
  role: RoleId,
): boolean {
  return (
    role === 'admin' ||
    role === 'librarian'
  );
}

/**
 * Administrator, Librarian, Faculty, and Staff can
 * create, edit, and delete project reports.
 *
 * HOD and Student have view-only access.
 */
export function canManageReports(
  role: RoleId,
): boolean {
  return (
    role === 'admin' ||
    role === 'librarian' ||
    role === 'faculty' ||
    role === 'staff'
  );
}

/**
 * Only Administrator and Librarian can manage
 * authors and categories.
 */
export function canManageAuthorsAndCategories(
  role: RoleId,
): boolean {
  return (
    role === 'admin' ||
    role === 'librarian'
  );
}

/**
 * Only the sole Administrator can manage
 * library memberships from the existing membership
 * management interface.
 *
 * Creating/provisioning a completely new user account
 * is Administrator-only and is handled separately by
 * the provision-member Edge Function.
 *
 * The manage-member-status Edge Function also restricts
 * status mutations to the Administrator, so librarian
 * must not see membership-management UI controls.
 */
export function canManageMembership(
  role: RoleId,
): boolean {
  return role === 'admin';
}

/**
 * Only the sole Administrator can create new
 * user accounts through the Member Module.
 *
 * The Add Member flow never permits creating another
 * Administrator.
 */
export function canCreateMembers(
  role: RoleId,
): boolean {
  return role === 'admin';
}

/**
 * Only Administrator and Librarian can perform
 * circulation operations such as issuing and returning
 * books.
 */
export function canManageCirculation(
  role: RoleId,
): boolean {
  return (
    role === 'admin' ||
    role === 'librarian'
  );
}

/**
 * Students, Faculty, and Staff (member-bearing roles) can view their own
 * loans and renew them themselves through the self_renew_book RPC.
 *
 * Librarian renewal (renewBook) remains Administrator/Librarian-only via
 * canManageCirculation; ownership itself is enforced server-side in
 * the RPC, this helper only drives the UI.
 */
export function canSelfRenew(role: RoleId): boolean {
  return (
    role === 'student' ||
    role === 'faculty' ||
    role === 'staff'
  );
}

/**
 * Only Administrator and Librarian can manage
 * fines.
 */
export function canManageFines(
  role: RoleId,
): boolean {
  return (
    role === 'admin' ||
    role === 'librarian'
  );
}

/**
 * Only Administrator can view audit logs.
 */
export function canViewAuditLogs(role: RoleId): boolean {
  return role === 'admin';
}

export function getAllowedViews(
  role: RoleId,
): ViewId[] {
  return rolePermissions[role] ?? [];
}

export function getAllowedNavItems(
  role: RoleId,
): NavItem[] {
  const allowed = new Set(
    getAllowedViews(role),
  );

  return navItems.filter((item) =>
    allowed.has(item.id),
  );
}

export function getRoleLabel(
  role: RoleId,
): string {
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

export function getRoleDescription(
  role: RoleId,
): string {
  const descriptions: Record<RoleId, string> = {
    admin:
      'Full system access with administrative privileges.',

    hod:
      'Department-level oversight, dashboards, reports, and lab manuals.',

    librarian:
      'Library operations — books, members, circulation, reports, reservations, fines, and lab manuals.',

    staff:
      'Access to the dashboard, reports, and lab manuals.',

    faculty:
      'Search books, manage reports, access lab manuals, reserve books, manage personal borrowing, and view fines.',

    student:
      'Search books, access lab manuals, reserve books, manage personal borrowing, view reports, fines, overdue books, and notifications.',
  };

  return descriptions[role] ?? '';
}