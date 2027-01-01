import {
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
      <div className="relative hidden w-1/2 overflow-hidden bg-[#16301b] lg:flex lg:flex-col">
        {/* Campus hero background — full bleed, no cropping */}
        <img
          src="/campus-hero.jpg"
          alt="Ramco Institute of Technology campus"
          className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover object-center"
        />
        {/* Gradient scrim over the hero image */}
        <div
          className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-b from-[#143326]/65 via-[#143326]/20 to-[#143326]/85"
          aria-hidden="true"
        />
        <div className="relative z-10 flex h-full w-full flex-col justify-between items-center px-12 py-10 text-center text-sidebar-text">
          {/* Top — centered RIT header */}
          <div className="relative z-10 flex flex-col items-center text-left">
            <div className="flex items-center gap-4">
              <img
                src="https://www.ritrjpm.ac.in/ritlogo.png"
                alt="RIT Logo"
                className="h-12 w-12 shrink-0 rounded-md bg-white object-contain p-0.5"
              />
              <div>
                <p className="font-serif text-xl font-bold tracking-wide uppercase text-white">
                  RAMCO INSTITUTE OF TECHNOLOGY
                </p>
                <p className="text-sm font-medium text-sidebar-text/90">
                  Department of Computer Science and Business Systems
                </p>
              </div>
            </div>
          </div>

          {/* Center focal block — headline, subtitle, bullets over sky/mountain area */}
          <div className="relative z-10 my-auto flex max-w-lg flex-col items-center text-center gap-4">
            {/* CSBS Library Portal pill */}
            <div className="relative z-10 flex justify-center">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-sidebar-active px-3 py-1 text-xs font-medium text-brass ring-1 ring-white/15">
                <span className="relative h-1.5 w-1.5 rounded-full bg-brass">
                  <span className="absolute inset-0 rounded-full bg-white opacity-20 animate-pulse" />
                </span>
                CSBS DEPARTMENTAL LIBRARY · ACTIVE
              </span>
            </div>

            <h2
              className="font-serif text-3xl font-bold tracking-tight text-white drop-shadow-md lg:text-4xl leading-tight"
            >
              Unified access to departmental knowledge.
            </h2>

            <p className="mt-2 text-sm font-medium tracking-wide max-w-md opacity-95 drop-shadow-sm">
              A centralized platform managing academic resources, circulation, and member records for the Department of Computer Science and Business Systems, RIT.
            </p>

            <ul className="mt-4 flex flex-col items-start gap-2 text-sm text-white">
              {[
                'Textbooks, laboratory manuals & archived project reports',
                'Real-time catalog availability & reservation management',
                'Automated circulation tracking & fine administration',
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

          {/* Footer — centered bottom */}
          <p className="text-xs text-sidebar-text/85 drop-shadow-sm">
            © 2026 Ramco Institute of Technology · Mon–Sat, 9:00 AM – 4:30 PM.
          </p>
        </div>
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