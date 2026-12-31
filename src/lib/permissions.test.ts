import { describe, expect, it } from 'vitest';

import {
  canAccessView,
  canCreateMembers,
  canManageAuthorsAndCategories,
  canManageBooks,
  canManageCirculation,
  canManageFines,
  canManageMembership,
  canManageReports,
  canSelfRenew,
  canViewAuditLogs,
  getAllowedNavItems,
  getAllowedViews,
  getRoleDescription,
  getRoleLabel,
} from '@/lib/permissions';
import type { RoleId } from '@/types';

const ALL_ROLES: RoleId[] = [
  'admin',
  'hod',
  'librarian',
  'staff',
  'faculty',
  'student',
];

describe('canAccessView', () => {
  it('grants admin every view except my-loans', () => {
    expect(canAccessView('admin', 'audit-logs')).toBe(true);
    expect(canAccessView('admin', 'members')).toBe(true);
    expect(canAccessView('admin', 'settings')).toBe(true);
    expect(canAccessView('admin', 'my-loans')).toBe(false);
  });

  it('grants hod and staff dashboard, reports, lab-manual, books, fines, my-loans, and notifications', () => {
    for (const role of ['hod', 'staff'] as const) {
      expect(canAccessView(role, 'dashboard')).toBe(true);
      expect(canAccessView(role, 'reports')).toBe(true);
      expect(canAccessView(role, 'lab-manual')).toBe(true);
      expect(canAccessView(role, 'books')).toBe(true);
      expect(canAccessView(role, 'fines')).toBe(true);
      expect(canAccessView(role, 'my-loans')).toBe(true);
      expect(canAccessView(role, 'notifications')).toBe(true);
    }
    expect(canAccessView('hod', 'members')).toBe(true);
    expect(canAccessView('staff', 'members')).toBe(false);
  });

  it('grants librarian operations but not audit logs or settings', () => {
    expect(canAccessView('librarian', 'members')).toBe(true);
    expect(canAccessView('librarian', 'issue-return')).toBe(true);
    expect(canAccessView('librarian', 'audit-logs')).toBe(false);
    expect(canAccessView('librarian', 'settings')).toBe(false);
  });

  it('gives students self-service views only', () => {
    expect(canAccessView('student', 'my-loans')).toBe(true);
    expect(canAccessView('student', 'overdue-books')).toBe(false);
    expect(canAccessView('student', 'members')).toBe(false);
    expect(canAccessView('student', 'issue-return')).toBe(false);
    expect(canAccessView('student', 'audit-logs')).toBe(false);
  });

  it('gives faculty my-loans but not member management', () => {
    expect(canAccessView('faculty', 'my-loans')).toBe(true);
    expect(canAccessView('faculty', 'members')).toBe(false);
    expect(canAccessView('faculty', 'audit-logs')).toBe(false);
  });
});

describe('capability helpers', () => {
  it('canManageBooks is admin/librarian only', () => {
    expect(canManageBooks('admin')).toBe(true);
    expect(canManageBooks('librarian')).toBe(true);
    expect(canManageBooks('staff')).toBe(false);
    expect(canManageBooks('student')).toBe(false);
  });

  it('canManageReports excludes hod and student', () => {
    for (const role of ['admin', 'librarian', 'faculty', 'staff'] as const) {
      expect(canManageReports(role)).toBe(true);
    }
    expect(canManageReports('hod')).toBe(false);
    expect(canManageReports('student')).toBe(false);
  });

  it('canManageAuthorsAndCategories / Circulation / Fines are admin/librarian only', () => {
    for (const role of ALL_ROLES) {
      const expected = role === 'admin' || role === 'librarian';
      expect(canManageAuthorsAndCategories(role)).toBe(expected);
      expect(canManageCirculation(role)).toBe(expected);
      expect(canManageFines(role)).toBe(expected);
    }
  });

  it('canManageMembership is admin only', () => {
    for (const role of ALL_ROLES) {
      expect(canManageMembership(role)).toBe(role === 'admin');
    }
  });

  it('canCreateMembers and canViewAuditLogs are admin only', () => {
    expect(canCreateMembers('admin')).toBe(true);
    expect(canViewAuditLogs('admin')).toBe(true);
    expect(canCreateMembers('librarian')).toBe(false);
    expect(canViewAuditLogs('librarian')).toBe(false);
  });

  it('canSelfRenew is student/faculty only', () => {
    expect(canSelfRenew('student')).toBe(true);
    expect(canSelfRenew('faculty')).toBe(true);
    expect(canSelfRenew('admin')).toBe(false);
    expect(canSelfRenew('librarian')).toBe(false);
  });
});

describe('role metadata and allowed views', () => {
  it('returns labels for every role', () => {
    expect(getRoleLabel('admin')).toBe('Administrator');
    expect(getRoleLabel('hod')).toBe('Head of Department');
    expect(getRoleLabel('student')).toBe('Student');
    for (const role of ALL_ROLES) {
      expect(getRoleDescription(role).length).toBeGreaterThan(0);
    }
  });

  it('returns the hod view list in order', () => {
    expect(getAllowedViews('hod')).toEqual([
      'dashboard',
      'books',
      'reports',
      'lab-manual',
      'reservations',
      'fines',
      'my-loans',
      'notifications',
      'members',
    ]);
  });

  it('returns nav items consistent with canAccessView for every role', () => {
    for (const role of ALL_ROLES) {
      const ids = getAllowedNavItems(role).map((item) => item.id);
      expect(ids).toContain('dashboard');
      for (const id of ids) {
        expect(canAccessView(role, id)).toBe(true);
      }
      if (role !== 'admin') {
        expect(ids).not.toContain('audit-logs');
        expect(ids).not.toContain('settings');
      }
    }
  });
});
