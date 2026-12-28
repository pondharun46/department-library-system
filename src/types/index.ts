// Shared domain types for the library management system.

import type { ComponentType } from 'react';

export type RoleId =
  | 'admin'
  | 'hod'
  | 'librarian'
  | 'staff'
  | 'faculty'
  | 'student';

export type ManagedMemberRole =
  | 'student'
  | 'faculty'
  | 'staff'
  | 'hod'
  | 'librarian';

export type MembershipType =
  | 'student'
  | 'faculty'
  | 'staff'
  | 'hod'
  | 'librarian'
  | 'admin';

export type ViewId =
  | 'dashboard'
  | 'books'
  | 'members'
  | 'issue-return'
  | 'reservations'
  | 'fines'
  | 'overdue-books'
  | 'my-loans'
  | 'notifications'
  | 'reports'
  | 'lab-manual'
  | 'settings'
  | 'audit-logs';

export interface NavItem {
  id: ViewId;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

export interface DashboardStat {
  id: 'total' | 'available' | 'issued' | 'overdue';
  label: string;
  value: number;
  hint: string;
  icon: ComponentType<{ className?: string }>;
  tone: 'primary' | 'success' | 'accent' | 'error';
}

export interface ActivityEntry {
  id: string;
  type:
    | 'issue'
    | 'return'
    | 'reservation'
    | 'fine'
    | 'acquisition';
  title: string;
  detail: string;
  timestamp: string;
}

export interface QuickAction {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  target: ViewId;
}

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  department: string | null;
  role: RoleId;
  register_number: string | null;
  employee_id: string | null;
  roll_no: string | null;
  year: number | null;
  section: string | null;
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

export type BookCopyStatus =
  | 'available'
  | 'issued'
  | 'reserved'
  | 'lost'
  | 'damaged'
  | 'maintenance'
  | 'retired';

export type BookCopyCondition =
  | 'new'
  | 'good'
  | 'fair'
  | 'damaged';

export type BookType =
  | 'Textbook'
  | 'Reference'
  | 'Research'
  | 'Fiction'
  | 'Non-Fiction'
  | 'Journal'
  | 'Magazine'
  | 'Newspaper'
  | 'Competitive Exam'
  | 'General'
  | 'Lab Manual'
  | 'Report';

export type BookAvailabilityFilter =
  | 'all'
  | 'available'
  | 'unavailable'
  | 'issued';

export interface Category {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface Author {
  id: string;
  name: string;
  bio: string | null;
  created_at: string;
  updated_at: string;
}

export interface Book {
  id: string;
  book_code: string;
  isbn: string | null;
  title: string;
  book_type: BookType;
  subtitle: string | null;
  description: string | null;
  publisher: string | null;
  publication_year: number | null;
  edition: string | null;
  language: string;
  pages: number | null;
  category_id: string | null;
  shelf_location: string | null;
  cover_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface BookAuthor {
  id: string;
  book_id: string;
  author_id: string;
  created_at: string;
}

export interface BookCopy {
  id: string;
  book_id: string;
  accession_number: string;
  barcode: string | null;
  status: BookCopyStatus;
  condition: BookCopyCondition;
  replacement_price: number;
  location: string | null;
  acquired_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface BookCopyCounts {
  total: number;
  available: number;
  issued: number;
  reserved: number;
  unavailable: number;
}

export interface BookWithDetails extends Book {
  category: Category | null;
  authors: Author[];
  copies: BookCopy[];
  copyCounts: BookCopyCounts;
}

export interface BookListFilters {
  query: string;
  categoryId: string;
  bookType: BookType | 'all';
  status: BookCopyStatus | 'all';
  availability: BookAvailabilityFilter;
}

export interface BookWriteInput {
  /**
   * Auto-generated for new books;
   * preserved when editing.
   */
  book_code?: string;

  title: string;
  book_type?: BookType;
  isbn?: string | null;
  subtitle?: string | null;
  description?: string | null;
  publisher?: string | null;
  publication_year?: number | null;
  edition?: string | null;
  language: string;
  pages?: number | null;
  category_id?: string | null;
  shelf_location?: string | null;
  cover_url?: string | null;
  authorIds: string[];
}

export interface BookCopyWriteInput {
  accession_number: string;
  barcode?: string | null;
  status: BookCopyStatus;
  condition: BookCopyCondition;
  replacement_price: number;
  location?: string | null;
  acquired_date?: string | null;
}

export interface Member {
  id: string;
  profile_id: string;
  member_code: string;
  membership_type: MembershipType;
  max_books: number;
  membership_date: string;
  expiry_date: string | null;
  date_of_birth?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProfileWithMember extends Profile {
  member: Member | null;
}

/**
 * Legacy/manual membership write input.
 *
 * New users must NOT be created through this type.
 * New account + profile + membership creation is handled
 * by the Administrator-controlled provisioning flow.
 */
export interface MemberWriteInput {
  member_code: string;
  membership_type: MembershipType;
  max_books: number;
  membership_date: string;
  expiry_date?: string | null;
  date_of_birth: string;
  is_active?: boolean;
}

/**
 * Profile fields that can be edited by the
 * Administrator-controlled Member Module.
 */
export interface ProfileWriteInput {
  full_name: string;
  phone?: string | null;
  department?: string | null;
  register_number?: string | null;
  employee_id?: string | null;
  roll_no?: string | null;
  year?: number | null;
  section?: string | null;
  role?: RoleId;
}

export interface Loan {
  id: string;
  member_id: string;
  book_copy_id: string;
  issued_by: string;
  issued_at: string;
  due_date: string;
  returned_at: string | null;
  returned_to: string | null;
  status:
    | 'active'
    | 'returned'
    | 'overdue'
    | 'lost';
  renewal_count: number;
  created_at: string;
  updated_at: string;
}

export interface LoanWithDetails extends Loan {
  member: Member & {
    profile: Profile;
  };
  book_copy: BookCopy & {
    book: Book;
  };
}

/**
 * Per-user notification preferences, persisted in the
 * `notification_settings` table (keyed by profile id).
 *
 * A missing row means every preference is enabled: the backend senders
 * (due-date reminders, fine notices, reservation holds) treat
 * "no row" as opted in and only skip users with an explicit `false`.
 */
export interface NotificationSettings {
  user_id: string;
  fine_notifications: boolean;
  due_date_reminders: boolean;
  reservation_notifications: boolean;
  created_at: string;
  updated_at: string;
}

/** Fields a member may change on their own notification settings. */
export interface NotificationSettingsUpdate {
  fine_notifications?: boolean;
  due_date_reminders?: boolean;
  reservation_notifications?: boolean;
}

export type ReservationStatus =
  | 'pending'
  | 'fulfilled'
  | 'cancelled'
  | 'expired';

export interface Reservation {
  id: string;
  member_id: string;
  book_id: string;
  reserved_at: string;
  expires_at: string | null;
  status: ReservationStatus;
  notified_at: string | null;
  fulfilled_at: string | null;
  fulfilled_loan_id: string | null;
  held_copy_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReservationWithDetails
  extends Reservation {
  member: Member & {
    profile: Profile;
  };
  book: Book & {
    category: Category | null;
  };
  queue_position: number;
}

export interface Report {
  id: string;
  report_code: string;
  serial_number: number;
  batch: string;
  register_number: string;
  student_name: string;
  project_title: string;
  supervisor_name: string;
  report_date: string;
  project_type:
    | 'Internal'
    | 'External';
  status:
    | 'Planned'
    | 'In Progress'
    | 'Completed';

  /**
   * PDF attachment information.
   *
   * The actual PDF file will be stored in
   * Supabase Storage. These fields store
   * its metadata and storage path.
   */
  file_path: string | null;
  file_name: string | null;
  file_size: number | null;
  file_type: string | null;

  created_at: string;
  updated_at: string;
}
