import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// getLocalCalendarDate never touches Supabase; mock the client module so
// importing auth.ts does not construct a real client.
vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import { AuthError, getLocalCalendarDate } from '@/services/auth';

describe('getLocalCalendarDate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('formats today as a zero-padded YYYY-MM-DD date', () => {
    vi.setSystemTime(new Date(2026, 5, 9, 23, 59, 0));
    expect(getLocalCalendarDate()).toBe('2026-06-09');
  });

  it('pads single-digit months and days', () => {
    vi.setSystemTime(new Date(2026, 0, 1, 0, 1, 0));
    expect(getLocalCalendarDate()).toBe('2026-01-01');
  });
});

describe('AuthError', () => {
  it('carries name, message, and code', () => {
    const error = new AuthError('Nope.', 'AUTH_401');

    expect(error.message).toBe('Nope.');
    expect(error.name).toBe('AuthError');
    expect(error.code).toBe('AUTH_401');
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(AuthError);
  });

  it('defaults code to undefined when omitted', () => {
    expect(new AuthError('Plain.').code).toBeUndefined();
  });
});
