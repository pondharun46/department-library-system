import { useState, type FormEvent } from 'react';
import { AlertCircle, ShieldCheck, UserCheck } from 'lucide-react';

import { Button } from '@/components/ui/Button';
import { Logo } from '@/components/Logo';
import { supabase } from '@/lib/supabase';

type InvitationVerificationType = 'invite' | 'recovery';

interface InvitationAcceptancePageProps {
  tokenHash: string;
  verificationType: InvitationVerificationType | null;
  onAccepted: () => void;
  onReturnToSignIn?: () => void;
}

export function InvitationAcceptancePage({
  tokenHash,
  verificationType,
  onAccepted,
  onReturnToSignIn,
}: InvitationAcceptancePageProps) {
  const [error, setError] = useState('');
  const [accepting, setAccepting] = useState(false);

  const invalidLink =
    tokenHash.trim().length === 0 || verificationType === null;
  const isRecovery = verificationType === 'recovery';
  const displayError =
    error ||
    (invalidLink
      ? 'This account setup link is incomplete or invalid. Ask the Administrator for a new link.'
      : '');

  function clearInvitationFragment() {
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}`,
    );
  }

  async function handleAccept(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (!tokenHash.trim() || !verificationType) {
      setError('This account setup link is incomplete or invalid. Ask the Administrator for a new link.');
      return;
    }

    setAccepting(true);

    try {
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: verificationType,
      });

      if (verifyError || !data.session || !data.user) {
        throw new Error(
          verifyError?.message || 'This invitation link is invalid, expired, or already used.',
        );
      }

      if (data.user.app_metadata?.needs_password_setup !== true) {
        await supabase.auth.signOut();
        throw new Error(
          'This account is not waiting for account setup. Contact the Administrator.',
        );
      }

      // Remove the one-time token hash from the URL fragment without relying
      // on same-document navigation events, then hand control back to App.tsx.
      clearInvitationFragment();
      onAccepted();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to accept this invitation. Contact the Administrator.',
      );
      setAccepting(false);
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
            <UserCheck className="h-6 w-6" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-primary-900">
            {isRecovery ? 'Continue your account setup' : 'Accept your library invitation'}
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            {isRecovery
              ? 'Your invitation was already verified, but password setup was not completed. Continue securely to choose your password.'
              : 'Confirm that you want to activate the Department Library System account created for you. You will choose your own password in the next step.'}
          </p>
        </div>

        {displayError && (
          <div className="mb-5 flex items-start gap-2 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{displayError}</span>
          </div>
        )}

        <div className="mb-5 rounded-lg border border-primary-100 bg-primary-50 p-3 text-xs text-primary-800">
          <p className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            This step only verifies your account setup link after you press the button. Opening this page or seeing its link preview does not consume the one-time token.
          </p>
        </div>

        <div className="mb-5 rounded-lg border border-warning-100 bg-warning-50 p-3 text-xs text-warning-800">
          <p className="font-medium">Accept this invitation in your own browser session.</p>
          <p className="mt-1">If another library account is already signed in on this browser, open this link in a private/incognito window or sign out first. Accepting the invitation signs this browser into the invited account.</p>
        </div>

        <form onSubmit={(event) => void handleAccept(event)}>
          <Button
            type="submit"
            size="lg"
            className="w-full"
            loading={accepting}
            disabled={invalidLink || accepting}
          >
            {isRecovery ? 'Continue account setup' : 'Accept invitation'}
          </Button>
        </form>

        {(invalidLink || error) && onReturnToSignIn && (
          <button
            type="button"
            className="mt-4 w-full text-center text-sm font-medium text-gray-500 transition hover:text-primary-700"
            onClick={() => {
              clearInvitationFragment();
              onReturnToSignIn();
            }}
          >
            Return to sign in
          </button>
        )}

        <p className="mt-5 text-center text-xs text-gray-500">
          If you were not expecting this invitation, close this page and contact your library Administrator.
        </p>
      </div>
    </div>
  );
}
