/**
 * Role contracts shared by the API and the web app.
 *
 * The wire values are what the database and HTTP API use (`UserRole` in the
 * Prisma schema); the labels are what the UI renders. Both directions of the
 * mapping live here so the API (validation, seeds, tests) and the web app
 * (adapters, RBAC guards) cannot drift apart.
 */

/** Wire (database/API) role values. Mirrors Prisma `UserRole`. */
export type WireRole = 'ADMIN' | 'HR_MANAGER' | 'MANAGER' | 'EMPLOYEE';

/** Display labels for roles, as rendered by the web app. */
export type Role = 'Admin' | 'HR Manager' | 'Manager' | 'Employee';

/** Wire role -> display label. */
export const ROLE_LABELS: Readonly<Record<WireRole, Role>> = {
  ADMIN: 'Admin',
  HR_MANAGER: 'HR Manager',
  MANAGER: 'Manager',
  EMPLOYEE: 'Employee',
};

/** Display label -> wire role. */
export const ROLE_WIRE_VALUES: Readonly<Record<Role, WireRole>> = {
  Admin: 'ADMIN',
  'HR Manager': 'HR_MANAGER',
  Manager: 'MANAGER',
  Employee: 'EMPLOYEE',
};

/**
 * Normalizes a wire value for lookup: upper-case, with spaces, hyphens and
 * underscores collapsed to a single underscore. Keeps tolerant parsing for
 * legacy payloads (`hr-manager`, ` hr manager `).
 */
export function normalizeWireValue(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s_-]+/g, '_');
}

/** Maps an API role to its display label. Unknown values fall back to Employee. */
export function toRoleLabel(value: string | null | undefined): Role {
  const wire = normalizeWireValue(value) as WireRole;
  return ROLE_LABELS[wire] ?? 'Employee';
}

/** Maps a display label to the wire role. Unknown labels fall back to EMPLOYEE. */
export function toWireRole(role: Role): WireRole {
  return (ROLE_WIRE_VALUES as Record<string, WireRole>)[role] ?? 'EMPLOYEE';
}
