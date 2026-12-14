// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

const { sendPasswordResetEmail } = vi.hoisted(() => ({
  sendPasswordResetEmail: vi.fn(),
}));

vi.mock('@/services/auth', () => ({ sendPasswordResetEmail }));

import { ForgotPasswordPage } from '@/pages/ForgotPasswordPage';

function renderPage(onReturnToSignIn = vi.fn(), initialEmail?: string) {
  render(
    <ForgotPasswordPage
      initialEmail={initialEmail}
      onReturnToSignIn={onReturnToSignIn}
    />,
  );
  return { onReturnToSignIn };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ForgotPasswordPage', () => {
  it('renders the email form and prefills the initial email', () => {
    renderPage(undefined, 'prefilled@example.com');

    expect(
      screen.getByRole('heading', { name: 'Reset your password' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).toHaveValue(
      'prefilled@example.com',
    );
  });

  it('requires an email before sending', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));

    expect(await screen.findByText('Email is required.')).toBeInTheDocument();
    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it('rejects malformed emails without calling the service', async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'not-an-email' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));

    expect(
      await screen.findByText('Enter a valid email address.'),
    ).toBeInTheDocument();
    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it('shows the generic confirmation after a successful send', async () => {
    sendPasswordResetEmail.mockResolvedValue(undefined);
    renderPage();

    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'user@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));

    await waitFor(() =>
      expect(sendPasswordResetEmail).toHaveBeenCalledWith('user@example.com'),
    );
    expect(
      await screen.findByText(/If an account exists for this email/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Send reset link' }),
    ).not.toBeInTheDocument();
  });

  it('surfaces service errors instead of the confirmation', async () => {
    sendPasswordResetEmail.mockRejectedValue(
      new Error('Unable to send the password reset email. Please try again later.'),
    );
    renderPage();

    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'user@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));

    expect(
      await screen.findByText(
        'Unable to send the password reset email. Please try again later.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/If an account exists for this email/),
    ).not.toBeInTheDocument();
  });

  it('calls onReturnToSignIn from the return button', () => {
    const onReturnToSignIn = vi.fn();
    renderPage(onReturnToSignIn);

    fireEvent.click(screen.getByRole('button', { name: 'Return to sign in' }));
    expect(onReturnToSignIn).toHaveBeenCalledTimes(1);
  });
});
