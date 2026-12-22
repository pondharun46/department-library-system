import { useState, type FormEvent } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  Library,
  AlertCircle,
  ShieldCheck,
} from 'lucide-react';

import { Button } from '@/components/ui/Button';
import { Logo } from '@/components/Logo';
import { isValidEmail } from '@/utils';
import { useAuth } from '@/hooks/useAuth';

interface FormErrors {
  email?: string;
  password?: string;
}

export function LoginPage() {
  const {
    signIn,
    logout,
    error: authError,
    clearError,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] =
    useState(false);

  const [remember, setRemember] =
    useState(true);

  const [errors, setErrors] =
    useState<FormErrors>({});

  const [loading, setLoading] =
    useState(false);

  const [formError, setFormError] =
    useState('');

  function validate(): FormErrors {
    const next: FormErrors = {};

    if (!email.trim()) {
      next.email = 'Email is required.';
    } else if (!isValidEmail(email)) {
      next.email =
        'Enter a valid email address.';
    }

    /*
     * Do not enforce a minimum password length here.
     * Newly provisioned/imported accounts default to DOB formatted as DDMMYYYY
     * (or an Admin-assigned password). Supabase Auth validates the credential.
     */
    if (!password) {
      next.password =
        'Password is required.';
    }

    return next;
  }

  async function handleSubmit(
    event: FormEvent,
  ) {
    event.preventDefault();

    setFormError('');
    clearError();

    const found = validate();

    setErrors(found);

    if (
      Object.keys(found).length > 0
    ) {
      return;
    }

    setLoading(true);

    try {
      /*
       * signIn() performs the complete application
       * authentication flow through useAuth/auth service.
       *
       * It verifies:
       * - Supabase Auth account
       * - profile
       * - active account
       * - valid role
       * - active library membership
       * - membership configuration
       */
      await signIn(
        email.trim(),
        password,
      );
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to sign in. Please check your credentials and account status.';

      const isInactive =
        typeof message === 'string' &&
        (message.toLowerCase().includes('inactive') ||
          message.toLowerCase().includes('deactivated'));

      if (isInactive) {
        await logout();
        setFormError('Your account is inactive. Contact the administrator.');
      } else {
        setFormError(message);
      }
    } finally {
      setLoading(false);
    }
  }

  const displayError =
    formError || authError;

  return (
    <div className="flex min-h-screen">
      {/* Left — branding panel */}
      <div className="relative hidden w-1/2 flex-col justify-between bg-primary-900 p-12 text-white lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='1'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-12V16h-2v6h-4v2h4v4h2v-4h4v-2h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E\")",
          }}
        />

        <div className="relative">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary-700 text-accent-300">
              <Library className="h-6 w-6" />
            </div>

            <div>
              <p className="font-serif text-xl font-semibold">
                Department of Computer Science
              </p>

              <p className="text-sm text-primary-200">
                Central Library
              </p>
            </div>
          </div>
        </div>

        <div className="relative max-w-md">
          <h2 className="font-serif text-3xl font-semibold leading-tight">
            Manage your library with clarity and control.
          </h2>

          <p className="mt-4 text-primary-200">
            Track books, members, circulation, and
            fines — all in one place. A modern system
            built for academic departments.
          </p>

          <ul className="mt-8 space-y-3 text-sm text-primary-100">
            {[
              'Real-time catalog and circulation',
              'Member management and history',
              'Overdue tracking and fine calculation',
            ].map((feature) => (
              <li
                key={feature}
                className="flex items-center gap-2.5"
              >
                <ShieldCheck className="h-4 w-4 text-accent-400" />
                {feature}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-primary-300">
          © {new Date().getFullYear()}{' '}
          Department of Computer Science.
          All rights reserved.
        </p>
      </div>

      {/* Right — form */}
      <div className="flex w-full flex-col items-center justify-center bg-gray-50 px-6 py-12 lg:w-1/2">
        <div className="w-full max-w-sm">
          {/* Mobile logo */}
          <div className="mb-8 flex justify-center lg:hidden">
            <Logo />
          </div>

          <div className="mb-8">
            <h1 className="font-serif text-2xl font-semibold text-primary-900">
              Welcome back
            </h1>

            <p className="mt-1.5 text-sm text-gray-500">
              Sign in to access the library system.
            </p>
          </div>

          {displayError && (
            <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />

              <span>
                {displayError}
              </span>
            </div>
          )}

          <form
            onSubmit={(event) =>
              void handleSubmit(event)
            }
            noValidate
            className="space-y-5"
          >
            {/* Email */}
            <div>
              <label
                htmlFor="email"
                className="label"
              >
                Email address
              </label>

              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />

                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  disabled={loading}
                  onChange={(event) => {
                    setEmail(
                      event.target.value,
                    );

                    if (errors.email) {
                      setErrors((previous) => ({
                        ...previous,
                        email: undefined,
                      }));
                    }

                    if (formError) {
                      setFormError('');
                    }

                    clearError();
                  }}
                  placeholder="you@ritrjpm.ac.in"
                  aria-invalid={Boolean(
                    errors.email,
                  )}
                  aria-describedby={
                    errors.email
                      ? 'email-error'
                      : undefined
                  }
                  className="input pl-10"
                />
              </div>

              {errors.email && (
                <p
                  id="email-error"
                  className="mt-1.5 text-xs text-error-600"
                >
                  {errors.email}
                </p>
              )}
            </div>

            {/* Password */}
            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="password"
                  className="label"
                >
                  Password
                </label>

                <button
                  type="button"
                  className="text-xs font-medium text-primary-600 hover:text-primary-800"
                  onClick={() => {
                    setFormError('');
                    clearError();
                    window.location.hash = email.trim()
                      ? `forgot-password?email=${encodeURIComponent(
                          email.trim(),
                        )}`
                      : 'forgot-password';
                  }}
                >
                  Forgot password?
                </button>
              </div>

              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />

                <input
                  id="password"
                  type={
                    showPassword
                      ? 'text'
                      : 'password'
                  }
                  autoComplete="current-password"
                  value={password}
                  disabled={loading}
                  onChange={(event) => {
                    setPassword(
                      event.target.value,
                    );

                    if (errors.password) {
                      setErrors(
                        (previous) => ({
                          ...previous,
                          password:
                            undefined,
                        }),
                      );
                    }

                    if (formError) {
                      setFormError('');
                    }

                    clearError();
                  }}
                  placeholder="••••••••"
                  aria-invalid={Boolean(
                    errors.password,
                  )}
                  aria-describedby={
                    errors.password
                      ? 'password-error'
                      : undefined
                  }
                  className="input pl-10 pr-10"
                />

                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    setShowPassword(
                      (value) => !value,
                    )
                  }
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 disabled:cursor-not-allowed disabled:opacity-50"
                  aria-label={
                    showPassword
                      ? 'Hide password'
                      : 'Show password'
                  }
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>

              {errors.password && (
                <p
                  id="password-error"
                  className="mt-1.5 text-xs text-error-600"
                >
                  {errors.password}
                </p>
              )}

              <p className="mt-1.5 text-xs text-gray-500">
                First-time sign-in: use your email and date of birth as{' '}
                <span className="font-medium text-gray-700">DDMMYYYY</span>.
              </p>
            </div>

            {/* Remember me */}
            <div className="flex items-center justify-between">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-600">
                <input
                  type="checkbox"
                  checked={remember}
                  disabled={loading}
                  onChange={(event) =>
                    setRemember(
                      event.target.checked,
                    )
                  }
                  className="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                />

                Remember me
              </label>
            </div>

            <Button
              type="submit"
              size="lg"
              loading={loading}
              className="w-full"
            >
              {loading
                ? 'Signing in…'
                : 'Sign in'}
            </Button>
          </form>

          <div className="mt-7 border-t border-gray-200 pt-6 text-center">
            <p className="text-sm text-gray-500">
              Accounts are created by the
              Administrator.
            </p>

            <p className="mt-1 text-xs text-gray-400">
              Initial password is your DOB (DDMMYYYY) unless changed by an
              Administrator.
            </p>

            <p className="mt-1 text-xs text-gray-400">
              Contact the Administrator if you
              need a library account.
            </p>
          </div>

          <p className="mt-6 text-center text-xs text-gray-400">
            Use your authorized college account to
            access the library system.
          </p>
        </div>
      </div>
    </div>
  );
}