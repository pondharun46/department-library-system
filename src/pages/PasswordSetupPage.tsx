import { useState, type FormEvent } from 'react';
import { AlertCircle, KeyRound, ShieldCheck } from 'lucide-react';

import { Button } from '@/components/ui/Button';
import { Logo } from '@/components/Logo';
import { supabase } from '@/lib/supabase';

export function PasswordSetupPage() {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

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
      const { data: userData, error: userError } =
        await supabase.auth.getUser();

      if (userError || !userData.user) {
        throw new Error(
          'Your invitation session is missing or expired. Open the invitation email again.',
        );
      }

      if (userData.user.app_metadata?.needs_password_setup !== true) {
        throw new Error(
          'This account is not waiting for invitation setup. Sign in again.',
        );
      }

      const { error: setupError } =
        await supabase.functions.invoke('complete-account-setup', {
          body: { password },
        });

      if (setupError) {
        throw new Error(
          setupError.message || 'Unable to set your password.',
        );
      }

      const { error: refreshError } =
        await supabase.auth.refreshSession();

      if (refreshError) {
        await supabase.auth.signOut();
        window.location.replace('/');
        return;
      }

      window.location.replace('/');
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to set your password. Please try again.',
      );
    } finally {
      setSaving(false);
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
            <KeyRound className="h-6 w-6" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-primary-900">
            Set your password
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            Your account invitation is accepted. Choose a private password to finish setting up your library account.
          </p>
        </div>

        {error && (
          <div className="mb-5 flex items-start gap-2 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-5">
          <div>
            <label htmlFor="new-password" className="label">New password</label>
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
            <label htmlFor="confirm-password" className="label">Confirm new password</label>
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
            Use at least 12 characters. Do not share your password with anyone.
          </p>

          <Button type="submit" size="lg" className="w-full" loading={saving}>
            Save password
          </Button>
        </form>

        <button
          type="button"
          className="mt-5 w-full text-center text-sm font-medium text-gray-500 transition hover:text-primary-700"
          onClick={() => {
            void supabase.auth.signOut().finally(() => {
              window.location.replace('/');
            });
          }}
        >
          Return to sign in
        </button>
      </div>
    </div>
  );
}
