import {
  useEffect,
  useState,
  type FormEvent,
} from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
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

  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const reduceMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
      <div className="relative hidden w-1/2 flex-col justify-between overflow-hidden bg-brand-primary p-12 text-sidebar-text lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          aria-hidden="true"
          style={{
            backgroundImage: `radial-gradient(circle at 50% 50%, rgba(255,255,255,0.16) 0%, transparent 60%), url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='1'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-12V16h-2v6h-4v2h4v4h2v-4h4v-2h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")`,
          }}
        />
        <div
          className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-brass/15 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10">
          <div className="flex items-center gap-3.5">
            <img
              src="https://www.ritrjpm.ac.in/ritlogo.png"
              alt="RIT Logo"
              className="h-12 w-12 shrink-0 rounded-md bg-white object-contain p-0.5"
            />

            <div>
              <p className="font-serif text-xl font-normal tracking-tight text-sidebar-text">
                Ramco Institute of Technology
              </p>

              <p className="text-sm font-medium text-sidebar-muted">
                Department of Computer Science and Business Systems
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 max-w-md">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sidebar-active px-3 py-1 text-xs font-medium text-brass ring-1 ring-white/15">
            CSBS Library Portal
          </span>

          <h2
            className="mt-4 font-serif text-3xl font-normal leading-tight tracking-tight text-sidebar-text"
            style={{
              opacity: reduceMotion || mounted ? 1 : 0,
              transform:
                reduceMotion || mounted
                  ? 'translateY(0)'
                  : 'translateY(6px)',
              transition: reduceMotion
                ? 'none'
                : 'opacity 1.1s ease-out, transform 1.1s ease-out',
            }}
          >
            CSBS books, lab manuals, and circulation — in one place.
          </h2>

          <p className="mt-4 text-sm leading-relaxed text-sidebar-muted">
            Built for Computer Science &amp; Business Systems students, faculty, and librarians at RIT, Rajapalayam.
          </p>

          <ul className="mt-8 space-y-3 text-sm text-sidebar-text">
            {[
              'Books, lab manuals & project reports',
              'Member borrowing history & reservations',
              'Due-date tracking & fine records',
            ].map((feature) => (
              <li
                key={feature}
                className="flex items-center gap-2.5"
              >
                <ShieldCheck className="h-4 w-4 shrink-0 text-brass" />
                {feature}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 text-xs text-sidebar-muted">
          © 2026 Ramco Institute of Technology · Mon–Sat, 9:00 AM – 4:30 PM.
        </p>
      </div>

      {/* Right — form */}
      <div className="relative flex w-full flex-col items-center justify-center bg-surface-workspace px-6 py-12 lg:w-1/2">
        <div className="relative w-full max-w-md rounded-card border border-line bg-surface-card p-7 shadow-elevated sm:p-8">
          {/* Mobile logo */}
          <div className="mb-7 flex justify-center lg:hidden">
            <Logo />
          </div>

          <div className="mb-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-secondary">
              CSBS LIBRARY ACCESS
            </p>
            <h1 className="mt-1 font-serif text-3xl font-normal text-ink-primary">
              Welcome back
            </h1>

            <p className="mt-1.5 text-sm text-ink-secondary">
              Sign in to access the library system.
            </p>
          </div>

          {displayError && (
            <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-status-overdue-text/25 bg-status-overdue-bg px-4 py-3 text-sm text-status-overdue-text">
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
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />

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
                  className="mt-1.5 text-xs text-status-overdue-text"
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
                  className="text-xs font-medium text-brand-primary transition-colors duration-150 hover:text-brand-hover"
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
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />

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
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-0.5 text-ink-muted transition-colors duration-150 hover:text-brand-primary disabled:cursor-not-allowed disabled:opacity-50"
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
                  className="mt-1.5 text-xs text-status-overdue-text"
                >
                  {errors.password}
                </p>
              )}

              <p className="mt-2 rounded-lg border border-line bg-surface-workspace/70 px-3 py-2 text-xs text-ink-secondary">
                First-time sign-in: use your email and date of birth as{' '}
                <span className="tabular-data font-semibold text-ink-primary">DDMMYYYY</span>.
              </p>
            </div>

            {/* Remember me */}
            <div className="flex items-center justify-between">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-secondary">
                <input
                  type="checkbox"
                  checked={remember}
                  disabled={loading}
                  onChange={(event) =>
                    setRemember(
                      event.target.checked,
                    )
                  }
                  className="h-4 w-4 rounded border-line-strong text-brand-primary focus:ring-brand-primary"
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

          <div className="mt-6 border-t border-line pt-5 text-center">
            <p className="text-sm font-medium text-ink-primary">
              Accounts are created by the Administrator.
            </p>

            <p className="mt-1 text-xs text-ink-secondary">
              Initial password is your DOB (<span className="tabular-data font-medium">DDMMYYYY</span>) unless changed by an Administrator.
            </p>

            <p className="mt-1 text-xs text-ink-secondary">
              Use your authorized college account to access the library system.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}