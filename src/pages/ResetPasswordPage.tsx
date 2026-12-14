import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, KeyRound, ShieldCheck, TriangleAlert } from 'lucide-react';

import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { Logo } from '@/components/Logo';
import { supabase } from '@/lib/supabase';
import { createAuditLog } from '@/services/auditLogs';
import { updatePassword } from '@/services/auth';

interface ResetPasswordPageProps {
  tokenHash?: string;
  onReturnToSignIn: () => void;
}

export function ResetPasswordPage({
  tokenHash,
  onReturnToSignIn,
}: ResetPasswordPageProps) {
  const [checking, setChecking] = useState(true);
  const [needsVerify, setNeedsVerify] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // Token-hash links (custom email template) do not establish a session
    // automatically; the user must confirm before verifyOtp() consumes the
    // one-time token. This mirrors InvitationAcceptancePage and prevents
    // link-preview scanners from burning the token.
    if (tokenHash) {
      setNeedsVerify(true);
      setChecking(false);
      return;
    }

    let cancelled = false;

    (async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (cancelled) return;

      setHasSession(Boolean(session));
      setChecking(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [tokenHash]);

  async function handleVerify() {
    if (!tokenHash) return;

    setError('');
    setSaving(true);

    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: 'recovery',
      });

      if (verifyError) {
        throw new Error(
          'This password reset link is invalid, expired, or has already been used. Request a new reset link and try again.',
        );
      }

      // Remove the one-time token from the URL now that the recovery
      // session is established.
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}`,
      );
      setHasSession(true);
      setNeedsVerify(false);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to verify this password reset link. Please try again.',
      );
      // One-time tokens cannot be retried after a failed verification;
      // fall through to the expired/invalid-link state below.
      setNeedsVerify(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (password.length < 12) {
      setError('Use at least 12 characters for your password.');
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

    setSaving(true);

    try {
      await updatePassword(password);

      // The recovery session is still authenticated here, so the audit log
      // can attribute the reset to this user before we sign out.
      await createAuditLog({
        action: 'password_reset_completed',
        entity_type: 'profile',
        details: { method: 'recovery' },
      });

      // Force a fresh sign-in with the new password rather than continuing
      // on the recovery session.
      await supabase.auth.signOut();
      onReturnToSignIn();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to update your password. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <Spinner label="Checking your reset link…" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-5 py-12">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-7 shadow-sm sm:p-9">
        <div className="mb-7 flex justify-center">
          <Logo />
        </div>

        <div className="mb-7 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-50 text-primary-700">
            <KeyRound className="h-6 w-6" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-primary-900">
            Choose a new password
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            Enter a new password for your library account. You will sign in
            again with it right after.
          </p>
        </div>


        {needsVerify ? (
          <>
            {error && (
              <div className="mb-5 flex items-start gap-2 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <p className="mb-5 text-sm text-gray-600">
              Confirm this is your password reset request to continue securely
              to choose a new password.
            </p>

            <Button
              type="button"
              size="lg"
              className="w-full"
              loading={saving}
              onClick={() => void handleVerify()}
            >
              Continue to reset password
            </Button>
          </>
        ) : hasSession ? (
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
            >
              <div>
                <label htmlFor="new-password" className="label">
                  New password
                </label>
                <input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  disabled={saving}
                  onChange={(event) => setPassword(event.target.value)}
                  className="input"
                  minLength={12}
                  maxLength={72}
                  required
                />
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
                  disabled={saving}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  className="input"
                  minLength={12}
                  maxLength={72}
                  required
                />
              </div>

              <p className="flex items-start gap-2 text-xs text-gray-500">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" />
                Use at least 12 characters. Do not share your password with
                anyone.
              </p>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                loading={saving}
              >
                Update password
              </Button>
            </form>
          </>
        ) : (
          <div className="mb-5 flex items-start gap-2 rounded-lg border border-warning-100 bg-warning-50 px-4 py-3 text-sm text-warning-800">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              This password reset link is invalid, expired, or has already
              been used. Request a new reset link and try again.
            </span>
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

