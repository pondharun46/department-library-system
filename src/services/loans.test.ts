import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// calendarDaysBetween/localCalendarDate never touch Supabase; mock the
// client module so importing loans.ts does not construct a real client.
vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import { calendarDaysBetween, utcCalendarDate } from '@/services/loans';

describe('calendarDaysBetween', () => {
  it('returns 0 for the same day', () => {
    expect(calendarDaysBetween('2026-06-15', '2026-06-15')).toBe(0);
  });

  it('counts forward days', () => {
    expect(calendarDaysBetween('2026-06-15', '2026-06-22')).toBe(7);
  });

  it('returns negative values when toDate is earlier', () => {
    expect(calendarDaysBetween('2026-06-22', '2026-06-15')).toBe(-7);
  });

  it('handles leap years', () => {
    // 2024 is a leap year: Feb 28 -> Mar 1 spans Feb 29.
    expect(calendarDaysBetween('2024-02-28', '2024-03-01')).toBe(2);
    // 2025 is not.
    expect(calendarDaysBetween('2025-02-28', '2025-03-01')).toBe(1);
  });

  it('handles year boundaries', () => {
    expect(calendarDaysBetween('2025-12-31', '2026-01-01')).toBe(1);
  });

  it('returns 0 for malformed dates in either argument', () => {
    expect(calendarDaysBetween('15-06-2026', '2026-06-22')).toBe(0);
    expect(calendarDaysBetween('2026-06-15', 'not-a-date')).toBe(0);
    expect(calendarDaysBetween('', '')).toBe(0);
  });

  it('rolls over impossible calendar dates via Date.UTC (current behavior)', () => {
    // 2026-02-31 normalizes to 2026-03-03, so the gap matches Feb 28 -> Mar 3.
    expect(calendarDaysBetween('2026-02-31', '2026-03-03')).toBe(0);
    expect(calendarDaysBetween('2026-02-28', '2026-03-03')).toBe(3);
  });
});

describe('utcCalendarDate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('formats today as a zero-padded YYYY-MM-DD date in UTC', () => {
    vi.setSystemTime(new Date('2026-01-05T12:00:00Z'));
    expect(utcCalendarDate()).toBe('2026-01-05');
  });

  it('formats double-digit month and day without padding changes', () => {
    vi.setSystemTime(new Date('2026-12-25T12:00:00Z'));
    expect(utcCalendarDate()).toBe('2026-12-25');
  });
});
