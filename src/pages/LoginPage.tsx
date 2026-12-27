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
      <div className="relative hidden w-1/2 flex-col justify-between overflow-hidden bg-rit-navy p-12 text-white lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='1'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-12V16h-2v6h-4v2h4v4h2v-4h4v-2h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E\")",
          }}
        />
        <div
          className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-rit-orange/15 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-rit-navy-light ring-1 ring-white/15 text-rit-amber shadow-subtle">
              <Library className="h-6 w-6" />
            </div>

            <div>
              <p className="font-serif text-xl font-semibold tracking-tight text-white">
                Ramco Institute of Technology
              </p>

              <p className="text-sm font-medium text-indigo-200/90">
                Department Library System
              </p>
            </div>
          </div>
        </div>

        <div className="relative max-w-md">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-rit-amber ring-1 ring-white/15">
            Institutional Portal
          </span>

          <h2 className="mt-4 font-serif text-3xl font-semibold leading-tight tracking-tight text-white">
            Manage your library with clarity and control.
          </h2>

          <p className="mt-4 text-sm leading-relaxed text-indigo-100/80">
            Track books, members, circulation, and
            fines — all in one place. A modern system
            built for academic departments.
          </p>

          <ul className="mt-8 space-y-3 text-sm text-indigo-100">
            {[
              'Real-time catalog and circulation',
              'Member management and history',
              'Overdue tracking and fine calculation',
            ].map((feature) => (
              <li
                key={feature}
                className="flex items-center gap-2.5"
              >
                <ShieldCheck className="h-4 w-4 shrink-0 text-rit-amber" />
                {feature}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-indigo-200/70">
          © {new Date().getFullYear()}{' '}
          Ramco Institute of Technology.
          All rights reserved.
        </p>
      </div>

      {/* Right — form */}
      <div className="relative flex w-full flex-col items-center justify-center bg-rit-surface-canvas px-6 py-12 lg:w-1/2">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-gradient-to-b from-rit-navy-tint/60 to-transparent"
          aria-hidden="true"
        />

        <div className="relative w-full max-w-md rounded-xl border border-rit-surface-border bg-rit-surface-card p-7 shadow-elevated sm:p-8">
          {/* Mobile logo */}
          <div className="mb-7 flex justify-center lg:hidden">
            <Logo />
          </div>

          <div className="mb-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-rit-orange">
              RIT Library Access
            </p>
            <h1 className="mt-1 font-serif text-2xl font-semibold text-rit-navy">
              Welcome back
            </h1>

            <p className="mt-1.5 text-sm text-rit-surface-body">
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
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />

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
                  className="text-xs font-medium text-rit-navy transition-colors duration-150 hover:text-rit-orange"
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
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />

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
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 transition-colors duration-150 hover:text-rit-navy disabled:cursor-not-allowed disabled:opacity-50"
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

              <p className="mt-2 rounded-lg border border-rit-surface-border bg-rit-surface-canvas px-3 py-2 text-xs text-rit-surface-body">
                First-time sign-in: use your email and date of birth as{' '}
                <span className="tabular-data font-semibold text-rit-navy">DDMMYYYY</span>.
              </p>
            </div>

            {/* Remember me */}
            <div className="flex items-center justify-between">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-rit-surface-body">
                <input
                  type="checkbox"
                  checked={remember}
                  disabled={loading}
                  onChange={(event) =>
                    setRemember(
                      event.target.checked,
                    )
                  }
                  className="h-4 w-4 rounded border-slate-300 text-rit-navy focus:ring-rit-navy"
                />

                Remember me
              </label>
            </div>

            <Button
              type="submit"
              size="lg"
              loading={loading}
              className="w-full bg-rit-orange text-white hover:bg-rit-orange-hover active:bg-rit-orange-hover"
            >
              {loading
                ? 'Signing in…'
                : 'Sign in'}
            </Button>
          </form>

          <div className="mt-6 border-t border-rit-surface-border pt-5 text-center">
            <p className="text-sm font-medium text-rit-surface-heading">
              Accounts are created by the Administrator.
            </p>

            <p className="mt-1 text-xs text-rit-surface-body">
              Initial password is your DOB (<span className="tabular-data font-medium">DDMMYYYY</span>) unless changed by an Administrator.
            </p>

            <p className="mt-1 text-xs text-slate-500">
              Use your authorized college account to access the library system.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}