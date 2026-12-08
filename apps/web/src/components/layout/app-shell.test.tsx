import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppShell } from './app-shell';

const useAuth = vi.fn();

vi.mock('@/contexts/auth-context', () => ({
  useAuth: () => useAuth(),
}));

function renderShell(
  user: { id: string; role: string; email: string } | null,
  path = '/app/employees',
) {
  useAuth.mockReturnValue({
    user,
    employee: user ? { firstName: 'Jane', lastName: 'Doe' } : null,
    logout: vi.fn(),
    hasPermission: (cap: string) => (user ? mockPerms(user.role).includes(cap) : false),
  });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppShell />
    </MemoryRouter>,
  );
}

function mockPerms(role: string): string[] {
  // Minimal capability sets used to exercise the sidebar filter branches.
  if (role === 'Admin')
    return [
      'manageOrg',
      'manageUsers',
      'viewAllEmployees',
      'viewAuditLog',
      'manageOffboarding',
      'manageRecruitment',
      'viewDirectReports',
      'viewFullAuditLog',
    ];
  if (role === 'HR Manager')
    return ['manageOrg', 'viewAllEmployees', 'viewAuditLog', 'viewDirectReports'];
  if (role === 'Manager')
    return ['viewDirectReports', 'manageRecruitmentDept', 'viewOwnOffboarding'];
  return [];
}

describe('AppShell', () => {
  beforeEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it('renders nothing when no user', () => {
    const { container } = renderShell(null);
    expect(container.firstChild).toBeNull();
  });

  it('renders all nav items for Admin', () => {
    renderShell({ id: '1', role: 'Admin', email: 'admin@example.com' });
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Departments')).toBeInTheDocument();
    expect(screen.getByText('Positions')).toBeInTheDocument();
    expect(screen.getByText('Audit log')).toBeInTheDocument();
    expect(screen.getByText('Offer letters')).toBeInTheDocument();
  });

  it('hides HR-only items for Manager', () => {
    renderShell({ id: '2', role: 'Manager', email: 'm@example.com' });
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(screen.queryByText('User management')).not.toBeInTheDocument();
    expect(screen.queryByText('Audit log')).not.toBeInTheDocument();
    // Managers keep permission-scoped recruitment pages.
    expect(screen.getByText('Candidate pipeline')).toBeInTheDocument();
  });

  it('collapses the sidebar on toggle', () => {
    renderShell({ id: '1', role: 'Admin', email: 'admin@example.com' });
    expect(screen.getByText('Collapse sidebar')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Collapse sidebar'));
    // When collapsed, the label is hidden (icon-only button).
    expect(screen.queryByText('Collapse sidebar')).not.toBeInTheDocument();
    // Section labels are hidden too, but the toggle stays reachable by name.
    const sidebar = screen.getByRole('complementary', { name: 'Sidebar' });
    expect(within(sidebar).queryByText('People')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument();
  });

  it('remembers the collapsed preference', () => {
    window.localStorage.setItem('peoplevate:sidebar-collapsed', 'true');
    renderShell({ id: '1', role: 'Admin', email: 'admin@example.com' });
    expect(screen.queryByText('Collapse sidebar')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument();
  });

  it('shows the build version in the sidebar footer', () => {
    renderShell({ id: '1', role: 'Admin', email: 'admin@example.com' });
    const sidebar = screen.getByRole('complementary', { name: 'Sidebar' });
    // Pattern, not a literal: the version tracks the package and release tag.
    expect(
      within(sidebar).getByRole('note', { name: /^Version \d+\.\d+\.\d+/ }),
    ).toBeInTheDocument();
  });

  it('hides the build version on the icon-only rail', () => {
    window.localStorage.setItem('peoplevate:sidebar-collapsed', 'true');
    renderShell({ id: '1', role: 'Admin', email: 'admin@example.com' });
    expect(screen.queryByRole('note', { name: /^Version / })).not.toBeInTheDocument();
  });

  it('keeps the build version on the collapse control row without merging their names', () => {
    renderShell({ id: '1', role: 'Admin', email: 'admin@example.com' });
    const sidebar = screen.getByRole('complementary', { name: 'Sidebar' });
    const toggle = within(sidebar).getByRole('button', { name: 'Collapse sidebar' });
    const note = within(sidebar).getByRole('note', { name: /^Version / });

    // Same footer row, but the note stays outside the button: it must not join
    // the control's accessible name or its click target.
    expect(toggle.parentElement).toContainElement(note);
    expect(toggle).not.toContainElement(note);
    expect(toggle).toHaveAccessibleName('Collapse sidebar');
  });

  it('shows the section and page in the header breadcrumb', () => {
    renderShell({ id: '1', role: 'Admin', email: 'admin@example.com' });
    const breadcrumb = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(breadcrumb).getByText('People')).toBeInTheDocument();
    expect(within(breadcrumb).getByText('Employees')).toBeInTheDocument();
  });

  it('exposes the account menu to assistive tech', () => {
    renderShell({ id: '1', role: 'Admin', email: 'admin@example.com' });
    expect(screen.getByRole('button', { name: 'Account menu for Jane Doe' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open navigation' })).toBeInTheDocument();
  });

  it('keeps an accessible name on the icon-only search trigger', () => {
    renderShell({ id: '1', role: 'Admin', email: 'admin@example.com' });
    // The visible "Search" label and shortcut hint are hidden below md; the
    // accessible name must not disappear with them.
    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();
  });

  it('opens the destination palette and filters by query', () => {
    renderShell({ id: '1', role: 'Admin', email: 'admin@example.com' });
    fireEvent.click(screen.getByRole('button', { name: /search/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    const input = screen.getByRole('combobox', { name: 'Search destinations' });
    fireEvent.change(input, { target: { value: 'audit' } });

    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(within(options[0]!).getByText('Audit log')).toBeInTheDocument();
  });

  it('navigates from the palette and closes it', () => {
    renderShell({ id: '1', role: 'Admin', email: 'admin@example.com' });
    fireEvent.click(screen.getByRole('button', { name: /search/i }));
    const input = screen.getByRole('combobox', { name: 'Search destinations' });
    fireEvent.change(input, { target: { value: 'departments' } });

    fireEvent.click(screen.getAllByRole('option')[0]!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not list destinations the role cannot access', () => {
    renderShell({ id: '2', role: 'Manager', email: 'm@example.com' });
    fireEvent.click(screen.getByRole('button', { name: /search/i }));
    const input = screen.getByRole('combobox', { name: 'Search destinations' });
    fireEvent.change(input, { target: { value: 'audit' } });
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(screen.getByText(/No destination matches/)).toBeInTheDocument();
  });

  it('shows the user display name in the header', () => {
    renderShell({ id: '1', role: 'Admin', email: 'admin@example.com' });
    expect(screen.getByText('Jane Doe')).toBeInTheDocument();
  });

  it('displays role badge', () => {
    renderShell({ id: '1', role: 'HR Manager', email: 'hr@example.com' });
    expect(screen.getByText('HR Manager')).toBeInTheDocument();
  });

  it('renders the user dropdown trigger', () => {
    renderShell({ id: '1', role: 'Admin', email: 'admin@example.com' });
    // The dropdown trigger is the button containing the display name.
    // Radix UI dropdowns don't render content in jsdom until triggered,
    // so we verify the trigger exists — the onClick handlers are tested via
    // the route integration and the profile/settings page tests.
    expect(screen.getByText('Jane Doe')).toBeInTheDocument();
  });
});
