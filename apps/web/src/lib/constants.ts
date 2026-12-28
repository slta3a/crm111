/**
 * Domain constants mirrored from @insent/shared (kept local so the web app
 * has zero runtime dependencies beyond Next/React/zod).
 * Status colors follow the design-system lead-status palette.
 */

export const LEAD_STATUSES = [
  'NEW', 'CONTACTED', 'QUALIFIED', 'UNQUALIFIED', 'FOLLOW_UP',
  'SITE_VISIT', 'BOOKING', 'CONTRACT', 'REJECTED',
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_STATUS_COLORS: Record<LeadStatus, { bg: string; text: string }> = {
  NEW: { bg: '#EFF6FF', text: '#1D4ED8' },
  CONTACTED: { bg: '#F0FDFA', text: '#0F766E' },
  QUALIFIED: { bg: '#F0FDF4', text: '#15803D' },
  UNQUALIFIED: { bg: '#F8FAFC', text: '#64748B' },
  FOLLOW_UP: { bg: '#FFFBEB', text: '#B45309' },
  SITE_VISIT: { bg: '#EEF2FF', text: '#4338CA' },
  BOOKING: { bg: '#ECFDF5', text: '#047857' },
  CONTRACT: { bg: '#ECFDF5', text: '#047857' },
  REJECTED: { bg: '#FEF2F2', text: '#B91C1C' },
};

export const DEAL_STAGES = ['NEW', 'QUALIFIED', 'NEGOTIATION', 'BOOKING', 'CONTRACT', 'WON', 'LOST'] as const;
export type DealStage = (typeof DEAL_STAGES)[number];

export const DEAL_STAGE_COLORS: Record<DealStage, { bg: string; text: string }> = {
  NEW: { bg: '#EFF6FF', text: '#1D4ED8' },
  QUALIFIED: { bg: '#F0FDF4', text: '#15803D' },
  NEGOTIATION: { bg: '#FFFBEB', text: '#B45309' },
  BOOKING: { bg: '#ECFDF5', text: '#047857' },
  CONTRACT: { bg: '#ECFDF5', text: '#047857' },
  WON: { bg: '#F0FDF4', text: '#15803D' },
  LOST: { bg: '#FEF2F2', text: '#B91C1C' },
};

export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PRIORITY_COLORS: Record<Priority, { bg: string; text: string }> = {
  LOW: { bg: '#F8FAFC', text: '#64748B' },
  MEDIUM: { bg: '#EFF6FF', text: '#1D4ED8' },
  HIGH: { bg: '#FFFBEB', text: '#B45309' },
  URGENT: { bg: '#FEF2F2', text: '#B91C1C' },
};

export const TASK_BUCKETS = ['today', 'overdue', 'upcoming', 'completed'] as const;
export type TaskBucket = (typeof TASK_BUCKETS)[number];

export const TASK_TYPES = ['FOLLOW_UP_CALL', 'SITE_VISIT', 'MEETING', 'REMINDER', 'RECOVERY', 'OTHER'] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const UNIT_STATUSES = ['AVAILABLE', 'RESERVED', 'SOLD', 'HELD'] as const;
export type UnitStatus = (typeof UNIT_STATUSES)[number];

export const UNIT_STATUS_COLORS: Record<UnitStatus, { bg: string; text: string }> = {
  AVAILABLE: { bg: '#F0FDF4', text: '#15803D' },
  RESERVED: { bg: '#FFFBEB', text: '#B45309' },
  SOLD: { bg: '#ECFDF5', text: '#047857' },
  HELD: { bg: '#EEF2FF', text: '#4338CA' },
};

export const UNIT_TYPES = [
  'APARTMENT', 'VILLA', 'TOWNHOUSE', 'DUPLEX', 'STUDIO',
  'PENTHOUSE', 'CHALET', 'COMMERCIAL', 'ADMINISTRATIVE', 'LAND', 'OTHER',
] as const;
export type UnitType = (typeof UNIT_TYPES)[number];

export const CALENDAR_EVENT_TYPES = ['SITE_VISIT', 'CUSTOMER_MEETING', 'FOLLOW_UP_CALL', 'REMINDER', 'OTHER'] as const;

export const INTEGRATION_PROVIDERS = [
  'META_MARKETING', 'FACEBOOK_LEAD_ADS', 'INSTAGRAM', 'TIKTOK_LEADS', 'WHATSAPP_CLOUD',
] as const;
export type IntegrationProvider = (typeof INTEGRATION_PROVIDERS)[number];

export const PERIODS = ['today', 'yesterday', 'week', 'month', 'custom'] as const;
export type Period = (typeof PERIODS)[number];

export const GOAL_METRICS = ['CALLS', 'SITE_VISITS', 'BOOKINGS', 'CONTRACTS', 'LEADS'] as const;
export const GOAL_PERIODS = ['DAILY', 'WEEKLY', 'MONTHLY'] as const;

export const ROLES = ['COMPANY_ADMIN', 'MANAGER', 'SALES'] as const;
export type Role = (typeof ROLES)[number];
