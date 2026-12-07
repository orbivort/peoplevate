import { describe, expect, it } from 'vitest';
import {
  ATTENDANCE_STATUS_LABELS,
  CANDIDATE_SOURCE_LABELS,
  CANDIDATE_STAGE_LABELS,
  CLEARANCE_ITEM_STATUS_LABELS,
  EMPLOYMENT_STATUS_LABELS,
  EMPLOYMENT_TYPE_LABELS,
  GENDER_LABELS,
  LEAVE_REQUEST_STATUS_LABELS,
  LEAVE_TYPE_LABELS,
  OFFBOARDING_STATUS_LABELS,
  REQUISITION_STATUS_LABELS,
  REVIEW_STATUS_LABELS,
  TIMESHEET_STATUSES,
  toAttendanceStatusLabel,
  toCandidateSourceLabel,
  toCandidateStageLabel,
  toClearanceItemStatusLabel,
  toEmploymentStatusLabel,
  toEmploymentTypeLabel,
  toGenderLabel,
  toLeaveRequestStatusLabel,
  toLeaveTypeLabel,
  toOffboardingStatusLabel,
  toRequisitionStatusLabel,
  toReviewStatusLabel,
  toTimesheetStatusLabel,
  toUserStatusLabel,
  USER_STATUS_LABELS,
} from './enums.js';

describe('enum label maps', () => {
  it('maps every employment type', () => {
    expect(toEmploymentTypeLabel('FULL_TIME')).toBe('Full-time');
    expect(toEmploymentTypeLabel('part_time')).toBe('Part-time');
    expect(toEmploymentTypeLabel('CONTRACT')).toBe('Contract');
    expect(toEmploymentTypeLabel('INTERN')).toBe('Full-time');
  });

  it('maps employment status and keeps the Active fallback', () => {
    expect(toEmploymentStatusLabel('NEW_HIRE')).toBe('New Hire');
    expect(toEmploymentStatusLabel('ON_LEAVE')).toBe('On Leave');
    expect(toEmploymentStatusLabel('RETIRED')).toBe('Active');
  });

  it('maps gender and user status', () => {
    expect(toGenderLabel('FEMALE')).toBe('Female');
    expect(toGenderLabel(null)).toBe('Other');
    expect(toUserStatusLabel('PENDING_SETUP')).toBe('pending_setup');
    expect(toUserStatusLabel(undefined)).toBe('active');
  });

  it('maps requisition, candidate stage and source', () => {
    expect(toRequisitionStatusLabel('PENDING_APPROVAL')).toBe('Pending Approval');
    expect(toRequisitionStatusLabel('ARCHIVED')).toBe('Closed');
    expect(toCandidateStageLabel('SCREENING')).toBe('Screening');
    expect(toCandidateStageLabel('WITHDRAWN')).toBe('Applied');
    expect(toCandidateSourceLabel('JOB_BOARD')).toBe('Job Board');
    expect(toCandidateSourceLabel('OTHER')).toBe('Direct');
  });

  it('maps attendance status, including the combined late/early value', () => {
    expect(toAttendanceStatusLabel('PRESENT')).toBe('Present');
    expect(toAttendanceStatusLabel('EARLY_DEPARTURE')).toBe('Early Departure');
    expect(toAttendanceStatusLabel('LATE_EARLY_DEPARTURE')).toBe('Late');
    expect(toAttendanceStatusLabel('UNKNOWN')).toBe('Absent');
  });

  it('maps leave type and leave request status', () => {
    expect(toLeaveTypeLabel('sick')).toBe('Sick');
    expect(toLeaveTypeLabel('SABBATICAL')).toBe('Annual');
    expect(toLeaveRequestStatusLabel('PENDING_HR_APPROVAL')).toBe('Pending HR Approval');
    expect(toLeaveRequestStatusLabel('EXPIRED')).toBe('Pending Manager Approval');
  });

  it('maps review, offboarding and clearance statuses', () => {
    expect(toReviewStatusLabel('SELF_EVALUATION')).toBe('Self-Evaluation');
    expect(toReviewStatusLabel('UNKNOWN')).toBe('Not Started');
    expect(toOffboardingStatusLabel('CLEARANCE_IN_PROGRESS')).toBe('Clearance In Progress');
    expect(toOffboardingStatusLabel('UNKNOWN')).toBe('Initiated');
    expect(toClearanceItemStatusLabel('WAIVED')).toBe('Waived');
    expect(toClearanceItemStatusLabel('UNKNOWN')).toBe('Pending');
  });

  it('labels timesheet statuses without changing their wire values', () => {
    expect(TIMESHEET_STATUSES).toEqual(['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED']);
    expect(toTimesheetStatusLabel('DRAFT')).toBe('Draft');
    expect(toTimesheetStatusLabel('approved')).toBe('Approved');
    expect(toTimesheetStatusLabel('UNKNOWN')).toBe('Draft');
  });

  it('exposes every wire value as a map key', () => {
    expect(Object.keys(EMPLOYMENT_TYPE_LABELS)).toEqual(['FULL_TIME', 'PART_TIME', 'CONTRACT']);
    expect(Object.keys(EMPLOYMENT_STATUS_LABELS)).toHaveLength(5);
    expect(Object.keys(GENDER_LABELS)).toHaveLength(3);
    expect(Object.keys(USER_STATUS_LABELS)).toHaveLength(3);
    expect(Object.keys(REQUISITION_STATUS_LABELS)).toEqual([
      'DRAFT',
      'PENDING_APPROVAL',
      'APPROVED',
      'PUBLISHED',
      'CLOSED',
    ]);
    expect(Object.keys(CANDIDATE_STAGE_LABELS)).toHaveLength(6);
    expect(Object.keys(CANDIDATE_SOURCE_LABELS)).toHaveLength(4);
    expect(Object.keys(ATTENDANCE_STATUS_LABELS)).toHaveLength(7);
    expect(Object.keys(LEAVE_TYPE_LABELS)).toHaveLength(4);
    expect(Object.keys(LEAVE_REQUEST_STATUS_LABELS)).toHaveLength(5);
    expect(Object.keys(REVIEW_STATUS_LABELS)).toHaveLength(5);
    expect(Object.keys(OFFBOARDING_STATUS_LABELS)).toHaveLength(5);
    expect(Object.keys(CLEARANCE_ITEM_STATUS_LABELS)).toHaveLength(3);
  });
});
