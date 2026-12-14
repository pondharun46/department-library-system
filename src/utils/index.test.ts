import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cn, formatRelativeTime, isValidEmail } from '@/utils';

describe('cn', () => {
  it('joins truthy class names with spaces', () => {
    expect(cn('a', 'b', 'c')).toBe('a b c');
  });

  it('filters falsy values', () => {
    expect(cn('a', false, 'b', null, undefined)).toBe('a b');
  });

  it('returns an empty string when nothing is truthy', () => {
    expect(cn()).toBe('');
    expect(cn(false, null)).toBe('');
  });
});

describe('isValidEmail', () => {
  it.each([
    'user@ritrjpm.ac.in',
    'a@b.co',
    'first.last+tag@college.edu',
  ])('accepts %s', (email) => {
    expect(isValidEmail(email)).toBe(true);
  });

  it('trims surrounding whitespace', () => {
    expect(isValidEmail('  user@example.com  ')).toBe(true);
  });

  it.each(['', 'plainaddress', 'a@b', 'a b@c.com', '@x.com', 'a@.com'])(
    'rejects %s',
    (email) => {
      expect(isValidEmail(email)).toBe(false);
    },
  );
});

describe('formatRelativeTime', () => {
  const NOW = new Date('2026-06-15T12:00:00.000Z');

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function minutesAgo(minutes: number): string {
    return new Date(NOW.getTime() - minutes * 60_000).toISOString();
  }

  it('returns "just now" under a minute', () => {
    expect(formatRelativeTime(minutesAgo(0))).toBe('just now');
  });

  it('formats minutes', () => {
    expect(formatRelativeTime(minutesAgo(5))).toBe('5m ago');
    expect(formatRelativeTime(minutesAgo(59))).toBe('59m ago');
  });

  it('formats hours', () => {
    expect(formatRelativeTime(minutesAgo(120))).toBe('2h ago');
  });

  it('formats days up to a week', () => {
    expect(formatRelativeTime(minutesAgo(3 * 24 * 60))).toBe('3d ago');
  });

  it('falls back to a calendar date after a week', () => {
    const iso = minutesAgo(30 * 24 * 60);
    expect(formatRelativeTime(iso)).toBe(
      new Date(iso).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      }),
    );
  });
});
