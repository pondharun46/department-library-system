import { Library, ShieldCheck, ArrowLeft } from 'lucide-react';

import { Button } from '@/components/ui/Button';
import { Logo } from '@/components/Logo';

export function StudentRegistrationPage() {
  function goToLogin() {
    window.location.href = '/';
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

            <p className="text-sm text-primary-200">
              Central Library
            </p>
          </div>
        </div>

        <div className="relative max-w-md">
          <h2 className="font-serif text-3xl font-semibold leading-tight">
            Library accounts are managed by the Administrator.
          </h2>

          <p className="mt-4 text-primary-200">
            Student accounts are created through the
            library Member Module to ensure that every
            account has the correct profile and library
            membership.
          </p>

          <ul className="mt-8 space-y-3 text-sm text-primary-100">
            {[
              'Administrator-controlled account creation',
              'Official student details are verified',
              'Library membership is created automatically',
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
          © {new Date().getFullYear()} Department of Computer Science.
          All rights reserved.
        </p>
      </div>

      {/* Information panel */}
      <div className="flex w-full flex-col items-center justify-center bg-gray-50 px-6 py-12 lg:w-1/2">
        <div className="w-full max-w-md">
          <div className="mb-8 flex justify-center lg:hidden">
            <Logo />
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary-50 text-primary-700">
              <Library className="h-6 w-6" />
            </div>

            <h1 className="mt-5 font-serif text-2xl font-semibold text-primary-900">
              Student Registration
            </h1>

            <p className="mt-2 text-sm leading-6 text-gray-600">
              Public student registration is not available.
              Student library accounts are created by the
              Administrator through the Member Module.
            </p>

            <div className="mt-6 rounded-lg border border-primary-100 bg-primary-50 p-4">
              <p className="text-sm font-medium text-primary-900">
                Need a library account?
              </p>

              <p className="mt-1 text-sm leading-5 text-primary-700">
                Contact the library Administrator and provide
                your official student details. The Administrator
                will create your account and library membership.
              </p>
            </div>

            <div className="mt-6 space-y-3">
              <Button
                type="button"
                size="lg"
                className="w-full"
                onClick={goToLogin}
              >
                <ArrowLeft className="h-4 w-4" />
                Back to Login
              </Button>
            </div>
          </div>

          <p className="mt-6 text-center text-xs text-gray-400">
            Use your authorized college account to access
            the library system.
          </p>
        </div>
      </div>
    </div>
  );
}
