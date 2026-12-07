import { describe, expect, it } from 'vitest';

import { navSections, resolveBreadcrumb, visibleNavSections } from './nav-config';

describe('resolveBreadcrumb', () => {
  it('resolves the dashboard without a section', () => {
    expect(resolveBreadcrumb('/app')).toEqual({ section: undefined, label: 'Dashboard' });
  });

  it('does not treat the dashboard as the owner of nested routes', () => {
    expect(resolveBreadcrumb('/app/settings')).toEqual({
      section: undefined,
      label: 'Account settings',
    });
    expect(resolveBreadcrumb('/app/profile')).toEqual({
      section: undefined,
      label: 'My profile',
    });
  });

  it('resolves nested nav routes to the deepest item', () => {
    expect(resolveBreadcrumb('/app/recruitment')).toEqual({
      section: 'Talent',
      label: 'Recruitment',
    });
    expect(resolveBreadcrumb('/app/recruitment/candidates')).toEqual({
      section: 'Talent',
      label: 'Candidate pipeline',
    });
  });

  it('keeps the list item for detail routes under the list', () => {
    expect(resolveBreadcrumb('/app/employees/8f3c')).toEqual({
      section: 'People',
      label: 'Employees',
    });
  });

  it('falls back to a readable last segment for unknown routes', () => {
    expect(resolveBreadcrumb('/app/some-new-page')).toEqual({ label: 'Some new page' });
  });
});

describe('visibleNavSections', () => {
  it('keeps only always-visible items when nothing is granted', () => {
    const sections = visibleNavSections(() => false);
    const labels = sections.flatMap((section) => section.items.map((item) => item.label));
    expect(labels).toEqual([
      'Dashboard',
      'Employees',
      'Attendance & leave',
      'Timesheets',
      'My data & privacy',
      'Performance',
      'Leave & holidays',
    ]);
  });

  it('includes capability-gated items only when the capability is granted', () => {
    const sections = visibleNavSections((capability) => capability === 'viewAuditLog');
    const labels = sections.flatMap((section) => section.items.map((item) => item.label));
    expect(labels).toContain('Audit log');
    expect(labels).not.toContain('User management');
  });

  it('uses the fallback capability for department-level managers', () => {
    const sections = visibleNavSections((capability) => capability === 'manageRecruitmentDept');
    const labels = sections.flatMap((section) => section.items.map((item) => item.label));
    expect(labels).toContain('Recruitment');
    expect(labels).toContain('Onboarding');
    // Offer letters stay HR-only.
    expect(labels).not.toContain('Offer letters');
  });
});

describe('nav labels', () => {
  it('has a unique destination for every item', () => {
    const destinations = navSections.flatMap((section) => section.items.map((item) => item.to));
    expect(new Set(destinations).size).toBe(destinations.length);
  });
});
