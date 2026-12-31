// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { supabase } from '@/lib/supabase';

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      resetPasswordForEmail: vi.fn(),
      verifyOtp: vi.fn(),
      updateUser: vi.fn(),
    },
  },
}));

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
  (supabase.auth.resetPasswordForEmail as ReturnType<typeof vi.fn>).mockResolvedValue({});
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
    fireEvent.click(screen.getByRole('button', { name: 'Send verification code' }));

    expect(await screen.findByText('Email is required.')).toBeInTheDocument();
    expect(supabase.auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it('rejects malformed emails without calling the service', async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'not-an-email' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send verification code' }));

    expect(
      await screen.findByText('Enter a valid email address.'),
    ).toBeInTheDocument();
    expect(supabase.auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it('transitions to the OTP step after a successful send', async () => {
    renderPage();

    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'user@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send verification code' }));

    await waitFor(() =>
      expect(supabase.auth.resetPasswordForEmail).toHaveBeenCalledWith(
        'user@example.com',
      ),
    );
    expect(
      await screen.findByLabelText('Verification code'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Send verification code' }),
    ).not.toBeInTheDocument();
  });

  it('shows a send error when the service fails', async () => {
    (supabase.auth.resetPasswordForEmail as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('Unable to send the verification code. Please try again later.'),
    );
    renderPage();

    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'user@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send verification code' }));

    expect(
      await screen.findByText(
        'Unable to send the verification code. Please try again later.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Send verification code' }),
    ).toBeInTheDocument();
  });

  it('calls onReturnToSignIn from the return button', () => {
    const onReturnToSignIn = vi.fn();
    renderPage(onReturnToSignIn);

    fireEvent.click(screen.getByRole('button', { name: 'Return to sign in' }));
    expect(onReturnToSignIn).toHaveBeenCalledTimes(1);
  });
});
