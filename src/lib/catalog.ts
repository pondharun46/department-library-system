import type { ComponentProps } from 'react';
import type { BookCopyCondition, BookCopyStatus, BookWithDetails } from '@/types';
import { Badge } from '@/components/ui/Badge';

type Tone = NonNullable<ComponentProps<typeof Badge>['tone']>;

export const COPY_STATUS_LABELS: Record<BookCopyStatus, string> = {
  available: 'Available',
  issued: 'Issued',
  reserved: 'Reserved',
  lost: 'Lost',
  damaged: 'Damaged',
  maintenance: 'Maintenance',
  retired: 'Retired',
};

export const COPY_CONDITION_LABELS: Record<BookCopyCondition, string> = {
  new: 'New',
  good: 'Good',
  fair: 'Fair',
  damaged: 'Damaged',
};

export function copyStatusTone(status: BookCopyStatus): Tone {
  switch (status) {
    case 'available':
      return 'success';
    case 'issued':
      return 'accent';
    case 'reserved':
      return 'primary';
    case 'maintenance':
      return 'warning';
    case 'lost':
    case 'damaged':
      return 'error';
    case 'retired':
      return 'neutral';
    default:
      return 'neutral';
  }
}

export function bookAvailabilityLabel(book: BookWithDetails): string {
  if (book.copyCounts.total === 0) return 'No copies';
  if (book.copyCounts.available > 0) return 'Available';
  if (book.copyCounts.issued > 0) return 'Issued';
  if (book.copyCounts.reserved > 0) return 'Reserved';
  return 'Unavailable';
}

export function bookAvailabilityTone(book: BookWithDetails): Tone {
  if (book.copyCounts.available > 0) return 'success';
  if (book.copyCounts.total === 0) return 'neutral';
  if (book.copyCounts.issued > 0) return 'accent';
  return 'warning';
}

export function formatAuthorNames(book: BookWithDetails): string {
  if (book.authors.length === 0) return 'Unknown author';
  return book.authors.map((author) => author.name).join(', ');
}

export function catalogErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
