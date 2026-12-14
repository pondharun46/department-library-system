// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  verifyOtp: vi.fn(),
  signOut: vi.fn(),
  updatePassword: vi.fn(),
  createAuditLog: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
      verifyOtp: mocks.verifyOtp,
      signOut: mocks.signOut,
    },
  },
}));

vi.mock('@/services/auth', () => ({ updatePassword: mocks.updatePassword }));
vi.mock('@/services/auditLogs', () => ({
  createAuditLog: mocks.createAuditLog,
}));

import { ResetPasswordPage } from '@/pages/ResetPasswordPage';

function sessionWithUser() {
  return { data: { session: { user: { id: 'user-1' } } }, error: null };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.signOut.mockResolvedValue({ error: null });
  mocks.createAuditLog.mockResolvedValue(undefined);
  mocks.updatePassword.mockResolvedValue(undefined);
});

describe('ResetPasswordPage', () => {
  it('shows the expired-link state when there is no session', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null }, error: null });
    render(<ResetPasswordPage onReturnToSignIn={vi.fn()} />);

    expect(
      await screen.findByText(/password reset link is invalid, expired/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Update password' }),
    ).not.toBeInTheDocument();
  });

  it('shows the password form for an established recovery session', async () => {
    mocks.getSession.mockResolvedValue(sessionWithUser());
    render(<ResetPasswordPage onReturnToSignIn={vi.fn()} />);

    expect(
      await screen.findByRole('button', { name: 'Update password' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('New password')).toBeInTheDocument();
    expect(screen.getByLabelText('Confirm new password')).toBeInTheDocument();
  });

  it('validates length and matching before calling updatePassword', async () => {
    mocks.getSession.mockResolvedValue(sessionWithUser());
    render(<ResetPasswordPage onReturnToSignIn={vi.fn()} />);

    const submit = await screen.findByRole('button', {
      name: 'Update password',
    });
    const newPassword = screen.getByLabelText('New password');
    const confirmPassword = screen.getByLabelText('Confirm new password');

    fireEvent.change(newPassword, { target: { value: 'short' } });
    fireEvent.change(confirmPassword, { target: { value: 'short' } });
    fireEvent.click(submit);
    expect(
      await screen.findByText('Use at least 12 characters for your password.'),
    ).toBeInTheDocument();

    fireEvent.change(newPassword, {
      target: { value: 'a-long-enough-password' },
    });
    fireEvent.change(confirmPassword, {
      target: { value: 'a-different-password' },
    });
    fireEvent.click(submit);
    expect(
      await screen.findByText('The passwords do not match.'),
    ).toBeInTheDocument();

    expect(mocks.updatePassword).not.toHaveBeenCalled();
  });

  it('updates the password, audits, signs out, and returns to sign-in', async () => {
    mocks.getSession.mockResolvedValue(sessionWithUser());
    const onReturnToSignIn = vi.fn();
    render(<ResetPasswordPage onReturnToSignIn={onReturnToSignIn} />);

    fireEvent.change(
      await screen.findByLabelText('New password'),
      { target: { value: 'a-long-enough-password' } },
    );
    fireEvent.change(screen.getByLabelText('Confirm new password'), {
      target: { value: 'a-long-enough-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }));

    await waitFor(() =>
      expect(mocks.updatePassword).toHaveBeenCalledWith(
        'a-long-enough-password',
      ),
    );
    expect(mocks.createAuditLog).toHaveBeenCalledWith({
      action: 'password_reset_completed',
      entity_type: 'profile',
      details: { method: 'recovery' },
    });
    await waitFor(() => expect(mocks.signOut).toHaveBeenCalledTimes(1));
    expect(onReturnToSignIn).toHaveBeenCalledTimes(1);
  });

  it('shows a confirm step for token_hash links and verifies on click', async () => {
    mocks.verifyOtp.mockResolvedValue({
      data: { session: { user: { id: 'user-1' } }, user: { id: 'user-1' } },
      error: null,
    });
    render(
      <ResetPasswordPage tokenHash="token-123" onReturnToSignIn={vi.fn()} />,
    );

    const continueButton = await screen.findByRole('button', {
      name: 'Continue to reset password',
    });
    expect(mocks.verifyOtp).not.toHaveBeenCalled();

    fireEvent.click(continueButton);

    await waitFor(() =>
      expect(mocks.verifyOtp).toHaveBeenCalledWith({
        token_hash: 'token-123',
        type: 'recovery',
      }),
    );
    expect(
      await screen.findByRole('button', { name: 'Update password' }),
    ).toBeInTheDocument();
  });

  it('falls to the expired state when token verification fails', async () => {
    mocks.verifyOtp.mockResolvedValue({
      data: { session: null, user: null },
      error: { message: 'Token has expired or is invalid' },
    });
    render(
      <ResetPasswordPage tokenHash="stale-token" onReturnToSignIn={vi.fn()} />,
    );

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Continue to reset password',
      }),
    );

    expect(
      await screen.findByText(/password reset link is invalid, expired/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Continue to reset password' }),
    ).not.toBeInTheDocument();
  });
});
