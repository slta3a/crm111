/**
 * Lead status model: labels, UI colors and the allowed transition matrix.
 * The API enforces `canTransition` on every status update; the UI renders
 * the same colors so both sides stay consistent.
 */

export const LEAD_STATUSES = [
  'NEW', 'CONTACTED', 'QUALIFIED', 'UNQUALIFIED', 'FOLLOW_UP',
  'SITE_VISIT', 'BOOKING', 'CONTRACT', 'REJECTED',
] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number];

export interface LeadStatusMeta {
  key: LeadStatus;
  labelAr: string;
  labelEn: string;
  /** { bg, text } — see design system status palette */
  bg: string;
  text: string;
}

export const LEAD_STATUS_META: Record<LeadStatus, LeadStatusMeta> = {
  NEW: { key: 'NEW', labelAr: 'جديد', labelEn: 'New', bg: '#EFF6FF', text: '#1D4ED8' },
  CONTACTED: { key: 'CONTACTED', labelAr: 'تم التواصل', labelEn: 'Contacted', bg: '#F0FDFA', text: '#0F766E' },
  QUALIFIED: { key: 'QUALIFIED', labelAr: 'مؤهل', labelEn: 'Qualified', bg: '#F0FDF4', text: '#15803D' },
  UNQUALIFIED: { key: 'UNQUALIFIED', labelAr: 'غير مؤهل', labelEn: 'Unqualified', bg: '#F8FAFC', text: '#64748B' },
  FOLLOW_UP: { key: 'FOLLOW_UP', labelAr: 'متابعة لاحقاً', labelEn: 'Follow-up', bg: '#FFFBEB', text: '#B45309' },
  SITE_VISIT: { key: 'SITE_VISIT', labelAr: 'زيارة موقع', labelEn: 'Site visit', bg: '#EEF2FF', text: '#4338CA' },
  BOOKING: { key: 'BOOKING', labelAr: 'حجز', labelEn: 'Booking', bg: '#ECFDF5', text: '#047857' },
  CONTRACT: { key: 'CONTRACT', labelAr: 'عقد', labelEn: 'Contract', bg: '#ECFDF5', text: '#047857' },
  REJECTED: { key: 'REJECTED', labelAr: 'مرفوض', labelEn: 'Rejected', bg: '#FEF2F2', text: '#B91C1C' },
};

/** Allowed transitions. Same-status (no-op) is always allowed. */
export const LEAD_STATUS_TRANSITIONS: Record<LeadStatus, LeadStatus[]> = {
  NEW: ['CONTACTED', 'FOLLOW_UP', 'QUALIFIED', 'UNQUALIFIED', 'REJECTED', 'SITE_VISIT'],
  CONTACTED: ['QUALIFIED', 'UNQUALIFIED', 'FOLLOW_UP', 'REJECTED', 'SITE_VISIT'],
  QUALIFIED: ['SITE_VISIT', 'FOLLOW_UP', 'UNQUALIFIED', 'REJECTED', 'BOOKING'],
  UNQUALIFIED: ['CONTACTED', 'FOLLOW_UP', 'REJECTED'],
  FOLLOW_UP: ['CONTACTED', 'QUALIFIED', 'SITE_VISIT', 'UNQUALIFIED', 'REJECTED'],
  SITE_VISIT: ['BOOKING', 'FOLLOW_UP', 'QUALIFIED', 'REJECTED', 'UNQUALIFIED'],
  BOOKING: ['CONTRACT', 'FOLLOW_UP', 'REJECTED'],
  CONTRACT: ['REJECTED'],
  REJECTED: ['CONTACTED', 'FOLLOW_UP'],
};

export function canTransition(from: LeadStatus, to: LeadStatus): boolean {
  if (from === to) return true;
  return LEAD_STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

/** Deal stages for the sales pipeline (separate from lead status). */
export const DEAL_STAGES = ['NEW', 'QUALIFIED', 'NEGOTIATION', 'BOOKING', 'CONTRACT', 'WON', 'LOST'] as const;
export type DealStage = (typeof DEAL_STAGES)[number];

export const DEAL_STAGE_META: Record<DealStage, { labelAr: string; labelEn: string }> = {
  NEW: { labelAr: 'فرصة جديدة', labelEn: 'New deal' },
  QUALIFIED: { labelAr: 'مؤهلة', labelEn: 'Qualified' },
  NEGOTIATION: { labelAr: 'تفاوض', labelEn: 'Negotiation' },
  BOOKING: { labelAr: 'حجز', labelEn: 'Booking' },
  CONTRACT: { labelAr: 'تعاقد', labelEn: 'Contract' },
  WON: { labelAr: 'مكسوبة', labelEn: 'Won' },
  LOST: { labelAr: 'مفقودة', labelEn: 'Lost' },
};
