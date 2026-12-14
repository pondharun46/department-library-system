import { describe, expect, it } from 'vitest';

import {
  bookAvailabilityLabel,
  bookAvailabilityTone,
  catalogErrorMessage,
  COPY_CONDITION_LABELS,
  COPY_STATUS_LABELS,
  copyStatusTone,
  formatAuthorNames,
} from '@/lib/catalog';
import type { BookCopyCounts, BookWithDetails } from '@/types';

function makeBook(
  counts: Partial<BookCopyCounts>,
  authorNames: string[] = [],
): BookWithDetails {
  return {
    authors: authorNames.map((name) => ({ name })),
    copyCounts: {
      total: 0,
      available: 0,
      issued: 0,
      reserved: 0,
      unavailable: 0,
      ...counts,
    },
  } as unknown as BookWithDetails;
}

describe('copy status labels and tones', () => {
  it('labels every status', () => {
    expect(COPY_STATUS_LABELS).toEqual({
      available: 'Available',
      issued: 'Issued',
      reserved: 'Reserved',
      lost: 'Lost',
      damaged: 'Damaged',
      maintenance: 'Maintenance',
      retired: 'Retired',
    });
  });

  it('labels every condition', () => {
    expect(COPY_CONDITION_LABELS).toEqual({
      new: 'New',
      good: 'Good',
      fair: 'Fair',
      damaged: 'Damaged',
    });
  });

  it.each([
    ['available', 'success'],
    ['issued', 'accent'],
    ['reserved', 'primary'],
    ['maintenance', 'warning'],
    ['lost', 'error'],
    ['damaged', 'error'],
    ['retired', 'neutral'],
  ] as const)('tones %s as %s', (status, tone) => {
    expect(copyStatusTone(status)).toBe(tone);
  });
});

describe('bookAvailabilityLabel', () => {
  it('prioritizes availability in order', () => {
    expect(bookAvailabilityLabel(makeBook({ total: 0 }))).toBe('No copies');
    expect(
      bookAvailabilityLabel(makeBook({ total: 2, available: 1, issued: 1 })),
    ).toBe('Available');
    expect(bookAvailabilityLabel(makeBook({ total: 1, issued: 1 }))).toBe(
      'Issued',
    );
    expect(bookAvailabilityLabel(makeBook({ total: 1, reserved: 1 }))).toBe(
      'Reserved',
    );
    expect(bookAvailabilityLabel(makeBook({ total: 1 }))).toBe('Unavailable');
  });
});

describe('bookAvailabilityTone', () => {
  it('maps availability states to tones', () => {
    expect(bookAvailabilityTone(makeBook({ total: 1, available: 1 }))).toBe(
      'success',
    );
    expect(bookAvailabilityTone(makeBook({ total: 0 }))).toBe('neutral');
    expect(bookAvailabilityTone(makeBook({ total: 1, issued: 1 }))).toBe(
      'accent',
    );
    expect(bookAvailabilityTone(makeBook({ total: 1, reserved: 1 }))).toBe(
      'warning',
    );
  });
});

describe('formatAuthorNames', () => {
  it('joins author names', () => {
    expect(
      formatAuthorNames(makeBook({}, ['Ada Lovelace', 'Alan Turing'])),
    ).toBe('Ada Lovelace, Alan Turing');
  });

  it('falls back to Unknown author', () => {
    expect(formatAuthorNames(makeBook({}))).toBe('Unknown author');
  });
});

describe('catalogErrorMessage', () => {
  it('uses the error message when present', () => {
    expect(catalogErrorMessage(new Error('boom'))).toBe('boom');
  });

  it('falls back for empty errors and non-errors', () => {
    expect(catalogErrorMessage(new Error(''))).toBe(
      'Something went wrong. Please try again.',
    );
    expect(catalogErrorMessage('nope', 'Custom fallback')).toBe(
      'Custom fallback',
    );
  });
});
