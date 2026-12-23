import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';

import { Button } from '@/components/ui/Button';
import { Logo } from '@/components/Logo';
import { supabase } from '@/lib/supabase';
import { isValidEmail } from '@/utils';

interface ForgotPasswordPageProps {
  initialEmail?: string;
  onReturnToSignIn: () => void;
}

type ResetStep = 'email' | 'otp' | 'success';

export function ForgotPasswordPage({
  initialEmail = '',
  onReturnToSignIn,
}: ForgotPasswordPageProps) {
  const [step, setStep] = useState<ResetStep>('email');
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);

  async function handleSendEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (!email.trim()) {
      setError('Email is required.');
      return;
    }

    if (!isValidEmail(email)) {
      setError('Enter a valid email address.');
      return;
    }

    setSending(true);

    try {
      const { error: resetError } =
        await supabase.auth.resetPasswordForEmail(email.trim());

      if (resetError) {
        throw new Error(
          'Unable to send the verification code. Please try again later.',
        );
      }

      setStep('otp');
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to send the verification code. Please try again later.',
      );
    } finally {
      setSending(false);
    }
  }

  async function handleResetSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (!code.trim()) {
      setError('Verification code is required.');
      return;
    }

    if (!password) {
      setError('New password is required.');
      return;
    }

    if (new TextEncoder().encode(password).length > 72) {
      setError('Use a password no longer than 72 UTF-8 bytes.');
      return;
    }

    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }

    setVerifying(true);

    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: code.trim(),
        type: 'recovery',
      });

      if (verifyError) {
        throw new Error(
          'Invalid or expired verification code. Please request a new code.',
        );
      }

      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        throw new Error(updateError.message);
      }

      // Clear the #forgot-password hash so a refresh keeps the user on
      // the dashboard instead of the reset page.
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}`,
      );

      setStep('success');
      setSuccess(
        'Your password has been reset successfully. You can now sign in with your new password.',
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to reset your password. Please try again.',
      );
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-5 py-12">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-7 shadow-sm sm:p-9">
        <div className="mb-7 flex justify-center">
          <Logo />
        </div>

        <div className="mb-7 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-50 text-primary-700">
            <Mail className="h-6 w-6" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-primary-900">
            Reset your password
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            Enter the email address for your library account. We will send
            you a verification code to choose a new password.
          </p>
        </div>

        {step === 'email' ? (
          <>
            {error && (
              <div className="mb-5 flex items-start gap-2 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form
              onSubmit={(event) => void handleSendEmail(event)}
              className="space-y-5"
              noValidate
            >
              <div>
                <label htmlFor="reset-email" className="label">
                  Email address
                </label>

                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
                  />

                  <input
                    id="reset-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    disabled={sending}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      if (error) setError('');
                    }}
                    placeholder="you@ritrjpm.ac.in"
                    aria-invalid={Boolean(error)}
                    className="input pl-10"
                  />
                </div>
              </div>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                loading={sending}
              >
                {sending ? 'Sending code…' : 'Send verification code'}
              </Button>
            </form>
          </>
        ) : step === 'otp' ? (
          <>
            {error && (
              <div className="mb-5 flex items-start gap-2 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form
              onSubmit={(event) => void handleResetSubmit(event)}
              className="space-y-5"
              noValidate
            >
              <div>
                <label htmlFor="reset-code" className="label">
                  Verification code
                </label>
                <input
                  id="reset-code"
                  type="text"
                  autoComplete="one-time-code"
                  value={code}
                  disabled={verifying}
                  onChange={(event) => {
                    setCode(event.target.value);
                    if (error) setError('');
                  }}
                  placeholder="verification code"
                  aria-invalid={Boolean(error)}
                  className="input"
                  maxLength={12}
                  required
                />
                <p className="mt-1 text-xs text-gray-500">
                  Enter the verification code sent to your email address.
                </p>
              </div>

              <div>
                <label htmlFor="new-password" className="label">
                  New password
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
                  />
                  <input
                    id="new-password"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    disabled={verifying}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      if (error) setError('');
                    }}
                    placeholder="••••••••"
                    aria-invalid={Boolean(error)}
                    className="input pl-10 pr-10"
                    required
                  />
                </div>
              </div>

              <div>
                <label htmlFor="confirm-password" className="label">
                  Confirm new password
                </label>
                <input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  disabled={verifying}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value);
                    if (error) setError('');
                  }}
                  placeholder="••••••••"
                  className="input"
                  required
                />
              </div>

              <p className="flex items-start gap-2 text-xs text-gray-500">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" />
                Do not share your verification code or password with anyone.
              </p>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                loading={verifying}
              >
                {verifying ? 'Resetting…' : 'Reset password'}
              </Button>
            </form>
          </>
        ) : (
          <div className="flex items-start gap-2 rounded-lg border border-primary-100 bg-primary-50 px-4 py-3 text-sm text-primary-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        <button
          type="button"
          className="mt-5 w-full text-center text-sm font-medium text-gray-500 transition hover:text-primary-700"
          onClick={onReturnToSignIn}
        >
          Return to sign in
        </button>
      </div>
    </div>
  );
}
