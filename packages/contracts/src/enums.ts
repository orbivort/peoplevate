/**
 * Enum contracts shared by the API and the web app.
 *
 * Each map is the single source of truth for one enum: its keys are the wire
 * values the API sends and accepts, its values are the labels the UI renders.
 * The `to*Label` helpers convert wire values to labels with the same tolerant
 * parsing and fallbacks the web adapters have always used.
 *
 * These mappings were ported verbatim from the former frontend adapters
 * (`apps/web/src/lib/api/adapters.ts`, `workflow-adapters.ts` and
 * `apps/web/src/data/data-layer.ts`); do not invent new values. The API parity
 * test asserts the wire keys match the corresponding Prisma enums.
 */
import { normalizeWireValue } from './roles.js';

/** Builds a wire -> label resolver for one enum map. */
function resolveLabel<T extends string>(labels: Readonly<Record<string, T>>, fallback: T) {
  return (value: string | null | undefined): T => labels[normalizeWireValue(value)] ?? fallback;
}

/** Wire EmploymentType -> label. */
export const EMPLOYMENT_TYPE_LABELS = {
  FULL_TIME: 'Full-time',
  PART_TIME: 'Part-time',
  CONTRACT: 'Contract',
} as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPE_LABELS)[keyof typeof EMPLOYMENT_TYPE_LABELS];
export const toEmploymentTypeLabel = resolveLabel(EMPLOYMENT_TYPE_LABELS, 'Full-time');

/** Wire EmploymentStatus -> label. */
export const EMPLOYMENT_STATUS_LABELS = {
  NEW_HIRE: 'New Hire',
  PROBATION: 'Probation',
  ACTIVE: 'Active',
  ON_LEAVE: 'On Leave',
  TERMINATED: 'Terminated',
} as const;
export type EmploymentStatus =
  (typeof EMPLOYMENT_STATUS_LABELS)[keyof typeof EMPLOYMENT_STATUS_LABELS];
export const toEmploymentStatusLabel = resolveLabel(EMPLOYMENT_STATUS_LABELS, 'Active');

/** Wire Gender -> label. */
export const GENDER_LABELS = {
  MALE: 'Male',
  FEMALE: 'Female',
  OTHER: 'Other',
} as const;
export type Gender = (typeof GENDER_LABELS)[keyof typeof GENDER_LABELS];
export const toGenderLabel = resolveLabel(GENDER_LABELS, 'Other');

/** Wire UserStatus -> frontend status literal. */
export const USER_STATUS_LABELS = {
  ACTIVE: 'active',
  DEACTIVATED: 'deactivated',
  PENDING_SETUP: 'pending_setup',
} as const;
export type UserStatus = (typeof USER_STATUS_LABELS)[keyof typeof USER_STATUS_LABELS];
export const toUserStatusLabel = resolveLabel(USER_STATUS_LABELS, 'active');

/** Wire UserStatus values, for the label -> wire direction. */
export type WireUserStatus = 'ACTIVE' | 'DEACTIVATED' | 'PENDING_SETUP';

/** Frontend status literal -> wire UserStatus. */
export const USER_STATUS_WIRE_VALUES: Readonly<Record<UserStatus, WireUserStatus>> = {
  active: 'ACTIVE',
  deactivated: 'DEACTIVATED',
  pending_setup: 'PENDING_SETUP',
};

/** Maps a status literal back to the wire value; unknown values fall back to ACTIVE. */
export function toWireUserStatus(status: UserStatus): WireUserStatus {
  return (USER_STATUS_WIRE_VALUES as Record<string, WireUserStatus>)[status] ?? 'ACTIVE';
}

/** Wire RequisitionStatus -> label. */
export const REQUISITION_STATUS_LABELS = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Pending Approval',
  APPROVED: 'Approved',
  PUBLISHED: 'Published',
  CLOSED: 'Closed',
} as const;
export type RequisitionStatus =
  (typeof REQUISITION_STATUS_LABELS)[keyof typeof REQUISITION_STATUS_LABELS];
export const toRequisitionStatusLabel = resolveLabel(REQUISITION_STATUS_LABELS, 'Closed');

/** Wire CandidateStage -> label. */
export const CANDIDATE_STAGE_LABELS = {
  APPLIED: 'Applied',
  SCREENING: 'Screening',
  INTERVIEW: 'Interview',
  OFFER: 'Offer',
  HIRED: 'Hired',
  REJECTED: 'Rejected',
} as const;
export type CandidateStage = (typeof CANDIDATE_STAGE_LABELS)[keyof typeof CANDIDATE_STAGE_LABELS];
export const toCandidateStageLabel = resolveLabel(CANDIDATE_STAGE_LABELS, 'Applied');

/** Wire CandidateSource -> label. */
export const CANDIDATE_SOURCE_LABELS = {
  REFERRAL: 'Referral',
  JOB_BOARD: 'Job Board',
  DIRECT: 'Direct',
  INTERNAL: 'Internal',
} as const;
export type CandidateSource =
  (typeof CANDIDATE_SOURCE_LABELS)[keyof typeof CANDIDATE_SOURCE_LABELS];
export const toCandidateSourceLabel = resolveLabel(CANDIDATE_SOURCE_LABELS, 'Direct');

/** Wire AttendanceStatus -> label. `LATE_EARLY_DEPARTURE` shares the Late label. */
export const ATTENDANCE_STATUS_LABELS = {
  PRESENT: 'Present',
  ABSENT: 'Absent',
  LATE: 'Late',
  EARLY_DEPARTURE: 'Early Departure',
  LATE_EARLY_DEPARTURE: 'Late',
  ON_LEAVE: 'On Leave',
  HOLIDAY: 'Holiday',
} as const;
export type AttendanceStatus =
  (typeof ATTENDANCE_STATUS_LABELS)[keyof typeof ATTENDANCE_STATUS_LABELS];
export const toAttendanceStatusLabel = resolveLabel(ATTENDANCE_STATUS_LABELS, 'Absent');

/** Wire LeaveType -> label. */
export const LEAVE_TYPE_LABELS = {
  ANNUAL: 'Annual',
  SICK: 'Sick',
  PERSONAL: 'Personal',
  UNPAID: 'Unpaid',
} as const;
export type LeaveType = (typeof LEAVE_TYPE_LABELS)[keyof typeof LEAVE_TYPE_LABELS];
export const toLeaveTypeLabel = resolveLabel(LEAVE_TYPE_LABELS, 'Annual');

/** Wire LeaveRequestStatus -> label. */
export const LEAVE_REQUEST_STATUS_LABELS = {
  PENDING_MANAGER_APPROVAL: 'Pending Manager Approval',
  PENDING_HR_APPROVAL: 'Pending HR Approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
} as const;
export type LeaveRequestStatus =
  (typeof LEAVE_REQUEST_STATUS_LABELS)[keyof typeof LEAVE_REQUEST_STATUS_LABELS];
export const toLeaveRequestStatusLabel = resolveLabel(
  LEAVE_REQUEST_STATUS_LABELS,
  'Pending Manager Approval',
);

/** Wire ReviewStatus -> label. */
export const REVIEW_STATUS_LABELS = {
  NOT_STARTED: 'Not Started',
  SELF_EVALUATION: 'Self-Evaluation',
  MANAGER_EVALUATION: 'Manager Evaluation',
  HR_REVIEW: 'HR Review',
  COMPLETED: 'Completed',
} as const;
export type ReviewStatus = (typeof REVIEW_STATUS_LABELS)[keyof typeof REVIEW_STATUS_LABELS];
export const toReviewStatusLabel = resolveLabel(REVIEW_STATUS_LABELS, 'Not Started');

/** Wire OffboardingStatus -> label. */
export const OFFBOARDING_STATUS_LABELS = {
  INITIATED: 'Initiated',
  CLEARANCE_IN_PROGRESS: 'Clearance In Progress',
  EXIT_INTERVIEW: 'Exit Interview',
  SETTLEMENT: 'Settlement',
  CLOSED: 'Closed',
} as const;
export type OffboardingStatus =
  (typeof OFFBOARDING_STATUS_LABELS)[keyof typeof OFFBOARDING_STATUS_LABELS];
export const toOffboardingStatusLabel = resolveLabel(OFFBOARDING_STATUS_LABELS, 'Initiated');

/** Wire ClearanceItemStatus -> label. */
export const CLEARANCE_ITEM_STATUS_LABELS = {
  PENDING: 'Pending',
  COMPLETE: 'Complete',
  WAIVED: 'Waived',
} as const;
export type ClearanceItemStatus =
  (typeof CLEARANCE_ITEM_STATUS_LABELS)[keyof typeof CLEARANCE_ITEM_STATUS_LABELS];
export const toClearanceItemStatusLabel = resolveLabel(CLEARANCE_ITEM_STATUS_LABELS, 'Pending');

/**
 * Timesheet status is the one enum the web app already uses in its wire form,
 * so the type keeps the wire values and only the labels are added here.
 */
export const TIMESHEET_STATUSES = ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED'] as const;
export type TimesheetStatus = (typeof TIMESHEET_STATUSES)[number];
export const TIMESHEET_STATUS_LABELS: Readonly<Record<TimesheetStatus, string>> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};
export function toTimesheetStatusLabel(value: string | null | undefined): string {
  return (TIMESHEET_STATUS_LABELS as Record<string, string>)[normalizeWireValue(value)] ?? 'Draft';
}
