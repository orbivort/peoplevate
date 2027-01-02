import { Field, Form, Formik, useFormikContext } from 'formik';
import { AlertCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { BrandLogo } from '@/components/ui/brand-logo';
import { useAuth } from '@/contexts/auth-context';
import { authRepo, type AuthProviders } from '@/lib/api/repositories';
import { config } from '@/lib/config';
import { validateEmail, validatePassword } from '@/lib/validation';

/**
 * Fixed, user-facing copy for the error codes the API puts on the login URL
 * after a failed SSO callback. Unknown codes fall back to a generic message;
 * raw provider errors are never echoed.
 */
const SSO_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  sso_denied: 'Single sign-on was cancelled.',
  sso_invalid_response: 'Single sign-on could not be completed. Please try again.',
  sso_unavailable:
    'Single sign-on is temporarily unavailable. You can still sign in with your password.',
  sso_no_account:
    'No Peoplevate account is linked to this identity. Contact your HR administrator.',
  sso_account_disabled: 'This account is deactivated or disabled. Contact your HR administrator.',
};

const GENERIC_SSO_ERROR = 'Single sign-on could not be completed. Please try again.';

function ssoErrorMessage(code: string | null): string | null {
  if (!code) return null;
  return SSO_ERROR_MESSAGES[code] ?? GENERIC_SSO_ERROR;
}

/**
 * Credentials accepted by the MSW mock handlers (`src/mocks/store.ts`) — the
 * same accounts seeded into `src/data/mock-data.ts`. Defined here rather than
 * imported from the mock data module so the real-API bundle never pulls the
 * demo dataset in for the login screen; the panel that renders them is gated
 * on `VITE_USE_MOCK` below.
 */
const demoAccounts = [
  { role: 'Admin', email: 'admin@example.com', password: 'Admin@12345!' },
  { role: 'HR Manager', email: 'hr@example.com', password: 'HR@12345!' },
  { role: 'Manager', email: 'manager@example.com', password: 'Manager@12345!' },
  { role: 'Employee', email: 'employee@example.com', password: 'Employee@12345!' },
];

interface LoginValues {
  email: string;
  password: string;
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  // The API redirects here with `?sso_error=<code>` after a failed SSO attempt.
  const [ssoErrorCode] = useState<string | null>(() =>
    typeof window === 'undefined'
      ? null
      : new URLSearchParams(window.location.search).get('sso_error'),
  );
  const [serverError, setServerError] = useState<string | null>(() =>
    ssoErrorMessage(ssoErrorCode),
  );
  const [providers, setProviders] = useState<AuthProviders | null>(null);
  // Written inline (not via `config.useMock`) so Vite substitutes the literal
  // at build time and the demo panel — with its credentials — is dropped from
  // real-API bundles. Mock mode is the only place these accounts exist.
  const showDemoAccounts = import.meta.env.VITE_USE_MOCK === 'true';

  // Load which sign-in methods the backend offers. Falls back to password-only
  // (getProviders resolves defaults) so the form is never blocked.
  useEffect(() => {
    let cancelled = false;
    void authRepo.getProviders().then((loaded) => {
      if (!cancelled) setProviders(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Keep the one-time SSO error code out of the address bar / history entry.
  useEffect(() => {
    if (!ssoErrorCode || typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.delete('sso_error');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  }, [ssoErrorCode]);

  const passwordEnabled = providers?.password ?? true;
  // After SSO the API redirects to a root-relative path; include the SPA base
  // path so sub-path deployments land back inside the app.
  const ssoReturnTo = `${config.basePath === '/' ? '' : config.basePath}/app`;

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <main className="flex flex-1 items-center px-6 py-14 sm:px-10 lg:pb-24">
        <div className="mx-auto w-full max-w-[22rem] animate-fade-up motion-reduce:animate-none">
          {/* Brand lockup opens the column instead of sitting in page chrome, so
              the whole sign-in composition shares one vertical axis. */}
          <div className="flex items-center justify-center gap-3">
            <BrandLogo className="size-8" />
            <span className="font-display text-lg tracking-tight text-foreground">Peoplevate</span>
          </div>
          <p className="mt-3 text-center text-2xs tracking-[0.14em] text-ink-500 uppercase">
            Auditable HR. HR with proof.
          </p>
          <h1 className="mt-6 text-center font-display text-3xl leading-[1.1] font-medium text-foreground">
            Sign in
          </h1>

          {serverError && (
            <div
              role="alert"
              className="mt-6 flex items-start gap-2.5 rounded-sm border-l-2 border-danger-500 bg-danger-50 px-3.5 py-3"
            >
              <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-danger-600" />
              <p className="text-sm leading-relaxed text-danger-700">{serverError}</p>
            </div>
          )}

          {providers?.oidc.enabled && (
            <div className="mt-8">
              <a
                href={authRepo.ssoLoginHref(ssoReturnTo)}
                className="flex h-12 w-full items-center justify-center rounded-md border border-border bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:border-ink-300 focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-hidden"
              >
                {providers.oidc.label}
              </a>
              {passwordEnabled && (
                <div className="my-6 flex items-center gap-3">
                  <span aria-hidden="true" className="h-px flex-1 bg-border" />
                  <span className="text-2xs tracking-[0.14em] text-ink-500 uppercase">
                    or sign in with email
                  </span>
                  <span aria-hidden="true" className="h-px flex-1 bg-border" />
                </div>
              )}
            </div>
          )}

          {passwordEnabled && (
            <Formik<LoginValues>
              initialValues={{ email: '', password: '' }}
              validate={(values) => {
                const errors: Partial<Record<keyof LoginValues, string>> = {};
                const emailErr = validateEmail(values.email);
                if (emailErr) errors.email = emailErr;
                const pwErr = validatePassword(values.password);
                if (pwErr) errors.password = pwErr;
                return errors;
              }}
              onSubmit={async (values, { setSubmitting }) => {
                setServerError(null);
                const res = await login(values.email, values.password);
                setSubmitting(false);
                if (res.success) {
                  await navigate('/app');
                } else {
                  setServerError(res.error ?? 'Login failed.');
                }
              }}
            >
              {({ isSubmitting, errors, touched }) => {
                const emailInvalid = Boolean(touched.email && errors.email);
                const passwordInvalid = Boolean(touched.password && errors.password);

                return (
                  <>
                    <Form noValidate className="mt-8">
                      <div className="space-y-5">
                        <div>
                          <label htmlFor="email" className={inputLabel}>
                            Email
                          </label>
                          <Field
                            id="email"
                            name="email"
                            type="email"
                            autoComplete="username"
                            autoFocus
                            placeholder="you@company.com"
                            aria-invalid={emailInvalid}
                            aria-describedby={emailInvalid ? 'email-error' : undefined}
                            className={inputClass(emailInvalid)}
                          />
                          {emailInvalid && (
                            <p id="email-error" className={fieldError}>
                              {errors.email}
                            </p>
                          )}
                        </div>

                        <div>
                          <label htmlFor="password" className={inputLabel}>
                            Password
                          </label>
                          <Field
                            id="password"
                            name="password"
                            type="password"
                            autoComplete="current-password"
                            placeholder="••••••••"
                            aria-invalid={passwordInvalid}
                            aria-describedby={passwordInvalid ? 'password-error' : undefined}
                            className={inputClass(passwordInvalid)}
                          />
                          {passwordInvalid && (
                            <p id="password-error" className={fieldError}>
                              {errors.password}
                            </p>
                          )}
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={isSubmitting}
                        aria-busy={isSubmitting}
                        className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-md bg-ink-950 text-sm font-medium text-ink-50 transition-colors hover:bg-ink-800 focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {isSubmitting ? (
                          <>
                            <span
                              aria-hidden="true"
                              className="size-4 animate-spin rounded-full border-2 border-ink-50/30 border-t-ink-50"
                            />
                            Signing in…
                          </>
                        ) : (
                          'Sign in'
                        )}
                      </button>

                      {/* After the submit button in the DOM so the primary flow
                        (email → password → Sign in) is not interrupted by a
                        secondary action when tabbing. */}
                      <div className="mt-4 text-center">
                        <Link to="/forgot-password" className={quietLink}>
                          Forgot password?
                        </Link>
                      </div>
                    </Form>
                    {showDemoAccounts && <DemoAccounts />}
                  </>
                );
              }}
            </Formik>
          )}
        </div>
      </main>
    </div>
  );
}

/**
 * Mock-mode shortcut list. Rendered only when `VITE_USE_MOCK === 'true'`, so
 * API deployments never expose demo credentials. Clicking a role fills the
 * form with that account's credentials and validates the fields.
 */
function DemoAccounts() {
  const { setValues } = useFormikContext<LoginValues>();

  return (
    <section aria-labelledby="demo-accounts-heading" className="mt-9 border-t border-border pt-5">
      <h2
        id="demo-accounts-heading"
        className="font-mono text-3xs font-medium tracking-[0.18em] text-ink-500 uppercase"
      >
        Mock mode · demo accounts
      </h2>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {demoAccounts.map((acc) => (
          <button
            key={acc.email}
            type="button"
            onClick={() => {
              // Fill both fields in one atomic update. Two `setFieldValue`
              // calls would each validate against the values snapshot from the
              // current render, so the second would see an empty email and
              // resurrect the blur-triggered "Email is required." error.
              void setValues({ email: acc.email, password: acc.password }, true);
            }}
            className="rounded-sm border border-border bg-transparent px-2.5 py-2 text-left transition-colors hover:border-ink-300 hover:bg-surface focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-hidden"
          >
            <span className="block text-xs font-medium text-ink-800">{acc.role}</span>
            <span className="mt-0.5 block truncate text-2xs text-ink-500">{acc.email}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

const inputLabel = 'block text-sm font-medium text-ink-700';
const fieldError = 'mt-1.5 text-xs leading-relaxed text-danger-600';
const quietLink =
  'rounded-xs text-xs font-medium text-accent-700 underline decoration-accent-300 decoration-1 underline-offset-4 transition-colors hover:decoration-accent-700 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2 focus-visible:ring-offset-background';

function inputClass(invalid: boolean) {
  const base =
    'mt-2 h-12 w-full rounded-md border bg-surface px-3.5 text-[0.9375rem] text-foreground shadow-2xs transition-colors placeholder:text-ink-400 focus-visible:ring-2 focus-visible:outline-hidden';
  const state = invalid
    ? 'border-danger-500 focus-visible:border-danger-500 focus-visible:ring-danger-500/25'
    : 'border-border focus-visible:border-accent-500 focus-visible:ring-accent-500/25';
  return `${base} ${state}`;
}
