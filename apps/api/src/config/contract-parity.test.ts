/**
 * Contract parity: the shared `@peoplevate/contracts` wire values must match
 * the Prisma enums the API validates against. If a schema enum gains or loses
 * a value, this test fails until the contracts package is updated too.
 *
 * Attendance status and leave types are intentionally absent: the API derives
 * attendance status from clock events and stores leave types as rows, so
 * neither has a Prisma enum to compare against.
 */
import { describe, expect, it } from 'vitest';
import {
  CANDIDATE_SOURCE_LABELS,
  CANDIDATE_STAGE_LABELS,
  CLEARANCE_ITEM_STATUS_LABELS,
  EMPLOYMENT_STATUS_LABELS,
  EMPLOYMENT_TYPE_LABELS,
  GENDER_LABELS,
  LEAVE_REQUEST_STATUS_LABELS,
  OFFBOARDING_STATUS_LABELS,
  REQUISITION_STATUS_LABELS,
  REVIEW_STATUS_LABELS,
  ROLE_LABELS,
  TIMESHEET_STATUSES,
  USER_STATUS_LABELS,
} from '@peoplevate/contracts';
import {
  CandidateSource,
  CandidateStage,
  ClearanceItemStatus,
  EmploymentStatus,
  EmploymentType,
  Gender,
  LeaveRequestStatus,
  OffboardingStatus,
  RequisitionStatus,
  ReviewStatus,
  TimesheetStatus,
  UserRole,
  UserStatus,
} from '#prisma';

/** Sorted wire values of a contracts label map. */
function wireValues(labels: Record<string, string>): string[] {
  return Object.keys(labels).sort();
}

/** Sorted values of a Prisma enum object. */
function prismaValues(enumObject: Record<string, string>): string[] {
  return Object.keys(enumObject).sort();
}

describe('contracts match the Prisma enums', () => {
  it('roles and user status', () => {
    expect(wireValues(ROLE_LABELS)).toEqual(prismaValues(UserRole));
    expect(wireValues(USER_STATUS_LABELS)).toEqual(prismaValues(UserStatus));
  });

  it('employment enums', () => {
    expect(wireValues(EMPLOYMENT_TYPE_LABELS)).toEqual(prismaValues(EmploymentType));
    expect(wireValues(EMPLOYMENT_STATUS_LABELS)).toEqual(prismaValues(EmploymentStatus));
    expect(wireValues(GENDER_LABELS)).toEqual(prismaValues(Gender));
  });

  it('recruitment enums', () => {
    expect(wireValues(REQUISITION_STATUS_LABELS)).toEqual(prismaValues(RequisitionStatus));
    expect(wireValues(CANDIDATE_STAGE_LABELS)).toEqual(prismaValues(CandidateStage));
    expect(wireValues(CANDIDATE_SOURCE_LABELS)).toEqual(prismaValues(CandidateSource));
  });

  it('leave, review and offboarding enums', () => {
    expect(wireValues(LEAVE_REQUEST_STATUS_LABELS)).toEqual(prismaValues(LeaveRequestStatus));
    expect(wireValues(REVIEW_STATUS_LABELS)).toEqual(prismaValues(ReviewStatus));
    expect(wireValues(OFFBOARDING_STATUS_LABELS)).toEqual(prismaValues(OffboardingStatus));
    expect(wireValues(CLEARANCE_ITEM_STATUS_LABELS)).toEqual(prismaValues(ClearanceItemStatus));
  });

  it('timesheet status', () => {
    expect([...TIMESHEET_STATUSES].sort()).toEqual(prismaValues(TimesheetStatus));
  });
});
