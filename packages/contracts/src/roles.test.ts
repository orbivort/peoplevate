import { describe, expect, it } from 'vitest';
import { normalizeWireValue, ROLE_LABELS, toRoleLabel, toWireRole } from './roles.js';

describe('roles', () => {
  it('maps every wire role to its label and back', () => {
    for (const [wire, label] of Object.entries(ROLE_LABELS)) {
      expect(toRoleLabel(wire)).toBe(label);
      expect(toWireRole(label)).toBe(wire);
    }
  });

  it('tolerates case, spaces, hyphens and underscores in wire values', () => {
    expect(normalizeWireValue(' hr-manager ')).toBe('HR_MANAGER');
    expect(toRoleLabel('hr manager')).toBe('HR Manager');
    expect(toRoleLabel('HR_MANAGER')).toBe('HR Manager');
  });

  it('falls back to Employee for unknown wire values', () => {
    expect(toRoleLabel(undefined)).toBe('Employee');
    expect(toRoleLabel('')).toBe('Employee');
    expect(toRoleLabel('OWNER')).toBe('Employee');
  });
});
