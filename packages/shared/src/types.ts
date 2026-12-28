/**
 * Shared API types — single source of truth for API ⇄ frontend contracts.
 * Kept free of any framework/ORM dependency so all apps can import it.
 */
import type { LeadStatus, DealStage } from './leads/lead-status';
import type { Role } from './permissions/permissions';

export type { LeadStatus, DealStage } from './leads/lead-status';
export type { Role } from './permissions/permissions';

// ---------------------------------------------------------------- entities

export interface PlanDto {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  monthlyPriceEgp: number;
  userLimit: number;
  /** -1 = unlimited */
  unitLimit: number;
  allowExtraUsers: boolean;
}

export interface SubscriptionDto {
  status: 'TRIAL' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED';
  plan?: PlanDto;
  startedAt?: string | null;
  expiresAt?: string | null;
  trialEndsAt?: string | null;
  durationMonths?: number;
  usedUsers: number;
  usedUnits: number;
  unitQuota: number; // -1 unlimited
  userQuota: number;
  importExportUsed: number;
  importExportLimit: number | null; // null = unlimited
}

export interface UserDto {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  status: 'ACTIVE' | 'INACTIVE';
  managerId?: string | null;
  managerName?: string | null;
  phone?: string | null;
  mfaEnabled: boolean;
  createdAt: string;
  /** lead counters for team views */
  openLeads?: number;
  doneToday?: number;
}

export interface LeadDto {
  id: string;
  fullName: string;
  /** masked for roles without leads.view.full_phone */
  phone: string;
  phoneMasked: boolean;
  email?: string | null;
  status: LeadStatus;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  sourceId: string;
  sourceName?: string;
  campaignId?: string | null;
  projectId?: string | null;
  projectName?: string | null;
  assignedSalesId?: string | null;
  assignedSalesName?: string | null;
  assignedManagerId?: string | null;
  budgetEgp?: number | null;
  preferredLocation?: string | null;
  preferredUnitType?: string | null;
  lastContactedAt?: string | null;
  nextFollowUpAt?: string | null;
  createdAt: string;
  updatedAt: string;
  notesCount?: number;
  tasksCount?: number;
}

export interface TaskDto {
  id: string;
  title: string;
  description?: string | null;
  type: 'FOLLOW_UP_CALL' | 'SITE_VISIT' | 'MEETING' | 'REMINDER' | 'RECOVERY' | 'OTHER';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  status: 'OPEN' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';
  dueAt: string;
  completedAt?: string | null;
  leadId?: string | null;
  leadName?: string | null;
  leadPhone?: string | null; // masked
  assigneeId: string;
  assigneeName?: string | null;
}

export interface KpiSnapshot {
  totalLeads: number;
  newLeads: number;
  contactedLeads: number;
  qualifiedLeads: number;
  followUpsDue: number;
  overdueLeads: number;
  bookings: number;
  contracts: number;
  rejectedLeads: number;
  unqualifiedLeads: number;
  conversionRate: number; // leads → (booking|contract) pct
  avgResponseMinutes?: number | null;
  siteVisits: number;
}

export interface LeaderboardRow {
  userId: string;
  fullName: string;
  role: Role;
  leads: number;
  contacted: number;
  bookings: number;
  contracts: number;
  tasksDone: number;
  score: number;
}

export interface SourcePerformanceRow {
  sourceId: string;
  sourceKey: string;
  nameAr: string;
  nameEn: string;
  leads: number;
  contacted: number;
  interested: number; // qualified + site visit + booking + contract
  notInterested: number; // rejected + unqualified
  bookings: number;
  contracts: number;
  contactRate: number; // pct
  conversionRate: number; // pct
}

export interface PricingPreviewDto {
  planCode: string;
  planMonthlyEgp: number;
  months: number;
  users: number;
  extraUsers: number;
  extraUserFeeMonthlyEgp: number;
  subtotalEgp: number;
  durationDiscountPct: number;
  volumeDiscountPct: number;
  appliedDiscountPct: number;
  discountEgp: number;
  totalEgp: number;
  firstTimeDiscountApplied: boolean;
}

export interface PaymentDto {
  id: string;
  status: 'PENDING' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  amountEgp: number;
  durationMonths: number;
  planNameAr: string;
  planNameEn: string;
  referenceNumber?: string | null;
  rejectionReason?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  receipt?: { id: string; originalName: string; mimeType: string; sizeBytes: number } | null;
  subscriptionExpiresAt?: string | null;
}

export interface NotificationDto {
  id: string;
  type: string;
  title: string;
  body: string;
  entity?: string | null;
  entityId?: string | null;
  readAt?: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------- envelope

export interface ApiError {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}
