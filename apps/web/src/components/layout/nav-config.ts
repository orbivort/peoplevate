import {
  Archive,
  Building2,
  CalendarClock,
  CalendarRange,
  CheckCircle2,
  ClipboardList,
  FileClock,
  FileText,
  FolderKanban,
  Inbox,
  KeyRound,
  LayoutDashboard,
  ShieldAlert,
  ShieldCheck,
  Scale,
  TrendingUp,
  Users,
  UserCheck,
  UserCog,
  UserMinus,
  UserPlus,
  ChartColumn,
  type LucideIcon,
} from 'lucide-react';

import type { AuthContextValue } from '@/contexts/auth-context';

/** Capability keys accepted by `AuthContextValue.hasPermission`. */
export type NavCapability = Parameters<AuthContextValue['hasPermission']>[0];

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Capability key from the permission matrix. */
  capability?: NavCapability;
  /** Fallback capability when the primary one is not granted. */
  fallbackCapability?: NavCapability;
  /** Always visible, but scoped at runtime (e.g. an employee sees only self). */
  alwaysVisible?: boolean;
  /** Match the path exactly — required for hub routes that have sibling child routes. */
  end?: boolean;
  /** Extra search terms surfaced in the command palette. */
  keywords?: string[];
}

export interface NavSection {
  title?: string;
  items: NavItem[];
}

export interface VisibleNavSection extends NavSection {
  /** Stable key for React lists — section titles repeat across renders. */
  key: string;
  items: NavItem[];
}

export const navSections: NavSection[] = [
  {
    items: [{ to: '/app', label: 'Dashboard', icon: LayoutDashboard, alwaysVisible: true }],
  },
  {
    title: 'People',
    items: [
      {
        to: '/app/employees',
        label: 'Employees',
        icon: Users,
        alwaysVisible: true,
        keywords: ['staff', 'directory', 'people'],
      },
      {
        to: '/app/attendance',
        label: 'Attendance & leave',
        icon: CalendarClock,
        alwaysVisible: true,
        keywords: ['clock', 'absence', 'time off'],
      },
      {
        to: '/app/timesheets',
        label: 'Timesheets',
        icon: CalendarRange,
        alwaysVisible: true,
        keywords: ['hours', 'week'],
      },
      {
        to: '/app/timesheets/approvals',
        label: 'Timesheet approvals',
        icon: CheckCircle2,
        capability: 'viewDirectReports',
        keywords: ['approve', 'pending', 'sign off'],
      },
      {
        to: '/app/timesheets/reports',
        label: 'Timesheet reports',
        icon: ChartColumn,
        capability: 'viewDirectReports',
        keywords: ['utilisation', 'summary'],
      },
      {
        to: '/app/my-data',
        label: 'My data & privacy',
        icon: ShieldCheck,
        alwaysVisible: true,
        keywords: ['gdpr', 'privacy', 'personal data'],
      },
    ],
  },
  {
    title: 'Talent',
    items: [
      {
        to: '/app/recruitment',
        // Requisitions hub: child routes below are also in this list, so the
        // parent must not stay active when a child page is open.
        label: 'Recruitment',
        icon: UserPlus,
        capability: 'manageRecruitment',
        fallbackCapability: 'manageRecruitmentDept',
        end: true,
        keywords: ['requisitions', 'hiring', 'jobs'],
      },
      {
        to: '/app/recruitment/candidates',
        label: 'Candidate pipeline',
        icon: Users,
        capability: 'manageRecruitment',
        fallbackCapability: 'manageRecruitmentDept',
        keywords: ['applicants', 'pipeline'],
      },
      {
        to: '/app/recruitment/interviews',
        label: 'Interviews',
        icon: CalendarClock,
        capability: 'manageRecruitment',
        fallbackCapability: 'manageRecruitmentDept',
        keywords: ['schedule', 'panel'],
      },
      {
        to: '/app/recruitment/offers',
        // HR-only: managers must not see offer letters.
        label: 'Offer letters',
        icon: FileText,
        capability: 'manageRecruitment',
        keywords: ['contract', 'compensation'],
      },
      {
        to: '/app/recruitment/onboarding',
        label: 'Onboarding',
        icon: UserCheck,
        capability: 'manageRecruitment',
        fallbackCapability: 'manageRecruitmentDept',
        keywords: ['new starter', 'induction'],
      },
      {
        to: '/app/performance',
        label: 'Performance',
        icon: TrendingUp,
        alwaysVisible: true,
        keywords: ['reviews', 'goals'],
      },
    ],
  },
  {
    title: 'Organization',
    items: [
      {
        to: '/app/departments',
        label: 'Departments',
        icon: Building2,
        capability: 'manageOrg',
      },
      {
        to: '/app/positions',
        label: 'Positions',
        icon: ClipboardList,
        capability: 'manageOrg',
        keywords: ['roles', 'job titles'],
      },
      {
        to: '/app/leave-holidays',
        label: 'Leave & holidays',
        icon: CalendarRange,
        alwaysVisible: true,
        keywords: ['calendar', 'public holidays', 'entitlement'],
      },
      {
        to: '/app/admin/projects',
        label: 'Projects',
        icon: FolderKanban,
        capability: 'manageOrg',
      },
      {
        to: '/app/users',
        label: 'User management',
        icon: UserCog,
        capability: 'manageUsers',
        keywords: ['accounts', 'access', 'admin'],
      },
      {
        to: '/app/offboarding',
        label: 'Offboarding',
        icon: UserMinus,
        capability: 'manageOffboarding',
        fallbackCapability: 'viewOwnOffboarding',
        keywords: ['exit', 'termination', 'leaver'],
      },
    ],
  },
  {
    title: 'Compliance',
    items: [
      {
        to: '/app/audit-log',
        label: 'Audit log',
        icon: FileClock,
        capability: 'viewAuditLog',
        keywords: ['trail', 'history'],
      },
      {
        to: '/app/compliance/retention',
        label: 'Data retention',
        icon: Archive,
        capability: 'manageRetention',
        keywords: ['policy', 'purge'],
      },
      {
        to: '/app/compliance/data-subject-rights',
        label: 'Data subject rights',
        icon: Scale,
        capability: 'manageDsar',
        keywords: ['gdpr', 'rights', 'policy'],
      },
      {
        to: '/app/compliance/dsar',
        // Previously "DSAR Queue" — jargon, and easily confused with the
        // rights page above. This is the request work queue.
        label: 'Request queue',
        icon: Inbox,
        capability: 'manageDsar',
        keywords: ['dsar', 'access request', 'queue'],
      },
      {
        to: '/app/compliance/consent',
        label: 'Consent',
        icon: FileText,
        capability: 'manageConsentAndKeys',
        keywords: ['permissions', 'agreements'],
      },
      {
        to: '/app/compliance/breach',
        label: 'Breach register',
        icon: ShieldAlert,
        capability: 'manageBreach',
        keywords: ['incident', 'security'],
      },
      {
        to: '/app/compliance/keys',
        label: 'Encryption keys',
        icon: KeyRound,
        capability: 'manageConsentAndKeys',
        keywords: ['crypto', 'rotation'],
      },
    ],
  },
];

export function isNavItemVisible(
  item: NavItem,
  hasPermission: AuthContextValue['hasPermission'],
): boolean {
  if (item.alwaysVisible) return true;
  if (item.capability && hasPermission(item.capability)) return true;
  if (item.fallbackCapability && hasPermission(item.fallbackCapability)) return true;
  return false;
}

/** Sections with permission-filtered items; empty sections are dropped. */
export function visibleNavSections(
  hasPermission: AuthContextValue['hasPermission'],
): VisibleNavSection[] {
  return navSections
    .map((section, index) => ({
      ...section,
      key: section.title ?? `section-${index}`,
      items: section.items.filter((item) => isNavItemVisible(item, hasPermission)),
    }))
    .filter((section) => section.items.length > 0);
}

const standaloneLabels: Record<string, string> = {
  '/app/profile': 'My profile',
  '/app/settings': 'Account settings',
};

function sentenceCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * Where the current route sits in the navigation tree. Routes that are not in
 * the sidebar (profile, settings, detail pages) fall back to the longest
 * matching section item, then to a readable version of the last path segment.
 */
export function resolveBreadcrumb(pathname: string): {
  section?: string | undefined;
  label: string;
} {
  const candidates = navSections.flatMap((section) =>
    section.items.map((item) => ({ item, section: section.title })),
  );

  const match = candidates
    .filter(({ item }) =>
      // The dashboard hub is a prefix of every app route but only owns `/app`.
      item.to === '/app'
        ? pathname === item.to
        : pathname === item.to || pathname.startsWith(`${item.to}/`),
    )
    .sort((a, b) => b.item.to.length - a.item.to.length)[0];

  if (match) return { section: match.section, label: match.item.label };

  const standalone = standaloneLabels[pathname];
  if (standalone) return { label: standalone };

  const segments = pathname.split('/').filter(Boolean);
  const last = segments[segments.length - 1];
  return { label: last ? sentenceCase(last.replace(/-/g, ' ')) : 'Overview' };
}
