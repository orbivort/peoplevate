import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LoginPage } from './login-page';
import { demoUsers } from '@/data/mock-data';

// --- Mocks ---

const loginMock = vi.fn();
const navigateMock = vi.fn();
const providersMock = vi.hoisted(() => vi.fn());

vi.mock('@/contexts/auth-context', () => ({
  useAuth: () => ({
    login: loginMock,
    logout: vi.fn(),
    hasPermission: vi.fn(),
    canViewEmployee: vi.fn(),
  }),
}));

vi.mock('@/lib/api/repositories', () => ({
  authRepo: {
    getProviders: providersMock,
    ssoLoginHref: (returnTo?: string) =>
      returnTo
        ? `/api/auth/oidc/start?returnTo=${encodeURIComponent(returnTo)}`
        : '/api/auth/oidc/start',
  },
}));

vi.mock('react-router', () => ({
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
  useNavigate: () => navigateMock,
}));

const emailValue = 'admin@example.com';
const passwordValue = 'Admin@12345!';

describe('LoginPage', () => {
  beforeEach(() => {
    loginMock.mockReset();
    loginMock.mockResolvedValue({ success: true });
    navigateMock.mockReset();
    providersMock.mockReset();
    providersMock.mockResolvedValue({
      password: true,
      oidc: { enabled: false, label: 'Sign in with Keycloak' },
    });
    window.history.replaceState({}, '', '/login');
  });

  afterEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, '', '/login');
  });

  it('renders the heading and form fields', () => {
    render(<LoginPage />);
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Sign in$/ })).toBeInTheDocument();
  });

  it('places the brand lockup above the sign-in heading', () => {
    render(<LoginPage />);
    const brand = screen.getByText('Peoplevate');
    const heading = screen.getByRole('heading', { name: 'Sign in' });

    expect(brand).toBeVisible();
    expect(brand.compareDocumentPosition(heading)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('does not expose demo accounts when mock mode is off', () => {
    vi.stubEnv('VITE_USE_MOCK', 'false');
    render(<LoginPage />);
    expect(screen.queryByText(/Mock mode/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /admin@example\.com/i })).not.toBeInTheDocument();
    // No leftover marketing copy either.
    expect(screen.queryByText(/employee lifecycle/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Welcome back/i)).not.toBeInTheDocument();
  });

  it('renders the forgot password link', () => {
    render(<LoginPage />);
    const link = screen.getByRole('link', { name: /Forgot password/i });
    expect(link).toBeInTheDocument();
    expect(link).toHaveAttribute('href', '/forgot-password');
  });

  it('tabs email -> password -> Sign in -> Forgot password', async () => {
    render(<LoginPage />);
    const user = userEvent.setup();

    const email = screen.getByLabelText('Email');
    const password = screen.getByLabelText('Password');
    const submit = screen.getByRole('button', { name: /^Sign in$/ });
    const forgot = screen.getByRole('link', { name: /Forgot password/i });

    email.focus();
    expect(email).toHaveFocus();

    await user.tab();
    expect(password).toHaveFocus();

    await user.tab();
    expect(submit).toHaveFocus();

    await user.tab();
    expect(forgot).toHaveFocus();
  });

  it('shows required-field validation errors when submitted empty', async () => {
    render(<LoginPage />);
    await userEvent.click(screen.getByRole('button', { name: /^Sign in$/ }));

    expect(await screen.findByText('Email is required.')).toBeInTheDocument();
    expect(screen.getByText('Password is required.')).toBeInTheDocument();

    // Validation errors are wired to their fields for assistive technology.
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Email is required.');
    expect(loginMock).not.toHaveBeenCalled();
  });

  it('shows format validation errors for an invalid email and short password', async () => {
    render(<LoginPage />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), 'not-an-email');
    await user.type(screen.getByLabelText('Password'), 'short');
    await user.click(screen.getByRole('button', { name: /^Sign in$/ }));

    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Must be at least 8 characters.')).toBeInTheDocument();
    expect(loginMock).not.toHaveBeenCalled();
  });

  it('navigates to /app on a successful login', async () => {
    loginMock.mockResolvedValue({ success: true });
    render(<LoginPage />);

    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), emailValue);
    await user.type(screen.getByLabelText('Password'), passwordValue);
    await user.click(screen.getByRole('button', { name: /^Sign in$/ }));

    await waitFor(() => expect(loginMock).toHaveBeenCalledWith(emailValue, passwordValue));
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/app'));
  });

  it('shows the returned server error when login fails', async () => {
    loginMock.mockResolvedValue({ success: false, error: 'Invalid credentials' });
    render(<LoginPage />);

    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), emailValue);
    await user.type(screen.getByLabelText('Password'), passwordValue);
    await user.click(screen.getByRole('button', { name: /^Sign in$/ }));

    expect(await screen.findByText('Invalid credentials')).toBeInTheDocument();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('shows a generic error message when login fails without an error string', async () => {
    loginMock.mockResolvedValue({ success: false, error: undefined });
    render(<LoginPage />);

    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), emailValue);
    await user.type(screen.getByLabelText('Password'), passwordValue);
    await user.click(screen.getByRole('button', { name: /^Sign in$/ }));

    expect(await screen.findByText('Login failed.')).toBeInTheDocument();
  });

  it('displays the submitting state while login is pending', async () => {
    let resolveLogin: (v: { success: boolean }) => void = () => {};
    loginMock.mockReturnValue(
      new Promise<{ success: boolean }>((resolve) => {
        resolveLogin = resolve;
      }),
    );
    render(<LoginPage />);

    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), emailValue);
    await user.type(screen.getByLabelText('Password'), passwordValue);
    await user.click(screen.getByRole('button', { name: /^Sign in$/ }));

    expect(screen.getByText('Signing in…')).toBeInTheDocument();

    resolveLogin({ success: true });
    await waitFor(() => expect(screen.queryByText('Signing in…')).not.toBeInTheDocument());
  });

  it('clears a previous server error before a new submit', async () => {
    loginMock.mockResolvedValueOnce({ success: false, error: 'First failure' });
    render(<LoginPage />);

    const user = userEvent.setup();
    const emailInput = screen.getByLabelText('Email');
    const passwordInput = screen.getByLabelText('Password');
    const submitButton = screen.getByRole('button', { name: /^Sign in$/ });

    await user.type(emailInput, emailValue);
    await user.type(passwordInput, passwordValue);
    await user.click(submitButton);
    expect(await screen.findByText('First failure')).toBeInTheDocument();

    // Second attempt succeeds -> error banner is removed and user is navigated.
    loginMock.mockResolvedValue({ success: true });
    await user.click(submitButton);

    await waitFor(() => expect(screen.queryByText('First failure')).not.toBeInTheDocument());
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/app'));
  });

  describe('mock mode demo accounts', () => {
    beforeEach(() => {
      vi.stubEnv('VITE_USE_MOCK', 'true');
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('renders the demo account panel for every demo role', () => {
      render(<LoginPage />);

      expect(screen.getByRole('heading', { name: /Mock mode · demo accounts/i })).toBeVisible();
      for (const role of ['Admin', 'HR Manager', 'Manager', 'Employee']) {
        expect(screen.getByText(role)).toBeInTheDocument();
      }
    });

    it('fills the form and submits when a demo account is clicked', async () => {
      render(<LoginPage />);

      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: /Admin.*admin@example\.com/i }));

      expect(screen.getByLabelText('Email')).toHaveValue('admin@example.com');
      expect(screen.getByLabelText('Password')).toHaveValue('Admin@12345!');

      await user.click(screen.getByRole('button', { name: /^Sign in$/ }));
      await waitFor(() =>
        expect(loginMock).toHaveBeenCalledWith('admin@example.com', 'Admin@12345!'),
      );
    });

    it('clears stale field errors when a demo account fills the form', async () => {
      render(<LoginPage />);

      const user = userEvent.setup();
      // Submit empty first so both field errors are on screen.
      await user.click(screen.getByRole('button', { name: /^Sign in$/ }));
      expect(await screen.findByText('Email is required.')).toBeInTheDocument();
      expect(screen.getByText('Password is required.')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /Admin.*admin@example\.com/i }));

      // The filled values are valid, so no error may survive the click.
      expect(screen.queryByText('Email is required.')).not.toBeInTheDocument();
      expect(screen.queryByText('Password is required.')).not.toBeInTheDocument();
    });

    it('stays in sync with the credentials the mock login store accepts', async () => {
      render(<LoginPage />);

      const user = userEvent.setup();
      for (const account of demoUsers) {
        await user.click(screen.getByRole('button', { name: new RegExp(account.email, 'i') }));

        expect(screen.getByLabelText('Email')).toHaveValue(account.email);
        expect(screen.getByLabelText('Password')).toHaveValue(account.password);
      }
    });
  });

  describe('OIDC single sign-on', () => {
    it('does not render an SSO button when the provider is disabled', async () => {
      render(<LoginPage />);
      await waitFor(() => expect(providersMock).toHaveBeenCalled());

      expect(
        screen.queryByRole('link', { name: /Sign in with Keycloak/i }),
      ).not.toBeInTheDocument();
      // Password login remains available.
      expect(screen.getByLabelText('Email')).toBeInTheDocument();
    });

    it('renders the SSO link alongside the password form when enabled', async () => {
      providersMock.mockResolvedValue({
        password: true,
        oidc: { enabled: true, label: 'Keycloak SSO' },
      });
      render(<LoginPage />);

      const ssoLink = await screen.findByRole('link', { name: 'Keycloak SSO' });
      expect(ssoLink).toHaveAttribute('href', '/api/auth/oidc/start?returnTo=%2Fapp');
      expect(screen.getByLabelText('Email')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Sign in$/ })).toBeInTheDocument();
    });

    it('hides the password form when password login is disabled', async () => {
      providersMock.mockResolvedValue({
        password: false,
        oidc: { enabled: true, label: 'Keycloak SSO' },
      });
      render(<LoginPage />);

      expect(await screen.findByRole('link', { name: 'Keycloak SSO' })).toBeInTheDocument();
      expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Sign in$/ })).not.toBeInTheDocument();
    });

    it('maps the sso_error query code to a friendly message and strips it from the URL', async () => {
      window.history.replaceState({}, '', '/login?sso_error=sso_no_account');
      render(<LoginPage />);

      expect(screen.getByRole('alert')).toHaveTextContent(
        'No Peoplevate account is linked to this identity.',
      );
      expect(window.location.search).toBe('');
    });

    it.each([
      ['sso_denied', 'Single sign-on was cancelled.'],
      ['sso_account_disabled', 'This account is deactivated or disabled.'],
      ['sso_unavailable', 'Single sign-on is temporarily unavailable.'],
      ['sso_invalid_response', 'Single sign-on could not be completed.'],
      ['some_unknown_code', 'Single sign-on could not be completed.'],
    ])('maps %s to a fixed user-facing message', async (code, expected) => {
      window.history.replaceState({}, '', `/login?sso_error=${code}`);
      render(<LoginPage />);

      expect(screen.getByRole('alert')).toHaveTextContent(expected);
    });
  });
});
