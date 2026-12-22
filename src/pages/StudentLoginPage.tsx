import { useState, type FormEvent } from 'react';
import { AlertCircle, Eye, EyeOff, Library, Lock, Mail } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Logo } from '@/components/Logo';
import { signInWithEmail, signOut } from '@/services/auth';

export function StudentLoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    setError('');

    if (!email.trim()) {
      setError('College email is required.');
      return;
    }

    if (!password) {
      setError('Password is required.');
      return;
    }

    setLoading(true);

    try {
      const profile = await signInWithEmail(email.trim(), password);

      if (profile.role !== 'student') {
        await signOut();
        throw new Error('This portal is only for student accounts.');
      }

      // App.tsx will handle the authenticated student after routing is added.
      window.location.href = '/student-dashboard';
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to sign in. Please check your credentials.';

      const isInactive =
        typeof message === 'string' &&
        (message.toLowerCase().includes('inactive') ||
          message.toLowerCase().includes('deactivated'));

      if (isInactive) {
        await signOut();
        setError('Your account is inactive. Contact the administrator.');
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen">
      {/* Branding */}
      <div className="relative hidden w-1/2 flex-col justify-between bg-primary-900 p-12 text-white lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='1'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-12V16h-2v6h-4v2h4v4h2v-4h4v-2h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E\")",
          }}
        />

        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary-700 text-accent-300">
            <Library className="h-6 w-6" />
          </div>

          <div>
            <p className="font-serif text-xl font-semibold">
              Department of Computer Science
            </p>
            <p className="text-sm text-primary-200">Central Library</p>
          </div>
        </div>

        <div className="relative max-w-md">
          <h2 className="font-serif text-3xl font-semibold leading-tight">
            Student Library Portal
          </h2>

          <p className="mt-4 text-primary-200">
            Access your library account, books, reservations, and fines.
          </p>

          <ul className="mt-8 space-y-3 text-sm text-primary-100">
            <li>✓ View your library membership</li>
            <li>✓ Check issued books</li>
            <li>✓ View fines and reservations</li>
          </ul>
        </div>

        <p className="relative text-xs text-primary-300">
          © {new Date().getFullYear()} Department of Computer Science.
        </p>
      </div>

      {/* Login form */}
      <div className="flex w-full flex-col items-center justify-center bg-gray-50 px-6 py-10 lg:w-1/2">
        <div className="w-full max-w-md">
          <div className="mb-6 flex justify-center lg:hidden">
            <Logo />
          </div>

          <div className="mb-6">
            <h1 className="font-serif text-2xl font-semibold text-primary-900">
              Student Login
            </h1>

            <p className="mt-1.5 text-sm text-gray-500">
              Sign in with your college email.
            </p>
          </div>

          {error && (
            <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Email */}
            <div>
              <label htmlFor="studentLoginEmail" className="label">
                College Email *
              </label>

              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />

                <input
                  id="studentLoginEmail"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setError('');
                  }}
                  className="input pl-10"
                  placeholder="9536YY244XXX@ritrjpm.ac.in"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="studentLoginPassword" className="label">
                  Password *
                </label>

                <button
                  type="button"
                  className="text-xs font-medium text-primary-600 hover:text-primary-800"
                  onClick={() => {
                    setError('');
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
                  id="studentLoginPassword"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setError('');
                  }}
                  className="input pl-10 pr-10"
                  placeholder="Enter your password"
                />

                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>

              <p className="mt-1.5 text-xs text-gray-500">
                First-time sign-in: use your date of birth formatted as{' '}
                <span className="font-medium text-gray-700">DDMMYYYY</span>.
              </p>
            </div>

            <Button
              type="submit"
              size="lg"
              loading={loading}
              className="w-full"
            >
              {loading ? 'Signing in…' : 'Sign In'}
            </Button>
          </form>

          <p className="mt-6 text-center text-xs text-gray-400">
            Student accounts and library memberships are created by the Administrator. Initial password is your DOB (DDMMYYYY) unless changed by an Administrator.
          </p>
        </div>
      </div>
    </div>
  );
}
