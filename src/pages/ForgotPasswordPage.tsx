import { useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Mail } from 'lucide-react';

import { Button } from '@/components/ui/Button';
import { Logo } from '@/components/Logo';
import { sendPasswordResetEmail } from '@/services/auth';
import { isValidEmail } from '@/utils';

interface ForgotPasswordPageProps {
  initialEmail?: string;
  onReturnToSignIn: () => void;
}

export function ForgotPasswordPage({
  initialEmail = '',
  onReturnToSignIn,
}: ForgotPasswordPageProps) {
  const [email, setEmail] = useState(initialEmail);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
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
      await sendPasswordResetEmail(email);
      // Always show the same confirmation, whether or not an account
      // exists for this email, so the response cannot be used to probe
      // account existence.
      setSent(true);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to send the password reset email. Please try again later.',
      );
    } finally {
      setSending(false);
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
            Enter the email address for your library account and we will send
            you a link to choose a new password.
          </p>
        </div>

        {sent ? (
          <div className="flex items-start gap-2 rounded-lg border border-primary-100 bg-primary-50 px-4 py-3 text-sm text-primary-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              If an account exists for this email, a password reset link is on
              its way. Follow the link in the email within the hour to choose
              a new password.
            </span>
          </div>
        ) : (
          <>
            {error && (
              <div className="mb-5 flex items-start gap-2 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form
              onSubmit={(event) => void handleSubmit(event)}
              className="space-y-5"
              noValidate
            >
              <div>
                <label htmlFor="reset-email" className="label">
                  Email address
                </label>

                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />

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
                {sending ? 'Sending…' : 'Send reset link'}
              </Button>
            </form>
          </>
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
