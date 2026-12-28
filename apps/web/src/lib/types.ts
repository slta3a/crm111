/**
 * API DTO types (docs/API.md) — the subset the UI consumes.
 */
import type { LeadStatus, DealStage, Priority, UnitStatus } from './constants';

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  role: 'COMPANY_ADMIN' | 'MANAGER' | 'SALES';
  mfaEnabled: boolean;
  locale: 'ar' | 'en';
  managerId?: string | null;
}

export interface SessionTenant {
  id: string;
  name: string;
  status: 'TRIAL' | 'ACTIVE' | 'SUSPENDED' | 'EXPIRED';
  locale: 'ar' | 'en';
  logoPath?: string | null;
  brandColor?: string | null;
  trialEndsAt?: string | null;
}

export interface SessionInfo {
  user: SessionUser;
  tenant: SessionTenant;
  subscription: {
    status: 'TRIAL' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED' | 'NONE';
    startedAt?: string | null;
    expiresAt?: string | null;
    plan?: {
      id: string;
      code: string;
      nameAr: string;
      nameEn: string;
      monthlyPriceEgp: number;
      userLimit: number;
      unitLimit: number;
    } | null;
    usage: {
      users: number;
      units: number;
      importExportUsed: number;
      importExportLimit: number | null;
    };
  } | null;
  subscriptionActive: boolean;
  permissions: string[];
}

export interface Lead {
  id: string;
  fullName: string;
  phone: string;
  phoneMasked: boolean;
  email: string | null;
  status: LeadStatus;
  priority: Priority;
  sourceId: string;
  sourceName?: string | null;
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
}

export interface LeadNoteDto {
  id: string;
  body: string;
  author: string;
  createdAt: string;
}

export interface LeadActivityDto {
  id: string;
  type: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  createdAt: string;
}

export interface LeadDetail extends Lead {
  notes: LeadNoteDto[];
  activities: LeadActivityDto[];
  tasks: Array<{ id: string; title: string; type: string; status: string; priority: string; dueAt: string }>;
  calls: Array<{ id: string; durationSec: number; outcome: string | null; occurredAt: string; consentObtained: boolean }>;
}

export interface TaskDto {
  id: string;
  title: string;
  description?: string | null;
  type: string;
  priority: Priority;
  status: 'OPEN' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';
  dueAt: string;
  completedAt?: string | null;
  leadId?: string | null;
  leadName?: string | null;
  assigneeId: string;
  assigneeName?: string | null;
}

export interface Deal {
  id: string;
  title: string;
  valueEgp: number;
  probability: number;
  expectedCloseAt?: string | null;
  stage: DealStage;
  lostReason?: string | null;
  leadId?: string | null;
  leadName?: string | null;
  projectId?: string | null;
  projectName?: string | null;
  unitId?: string | null;
  unitCode?: string | null;
  salesUserId: string;
  salesUserName?: string | null;
}

export interface ProjectDto {
  id: string;
  name: string;
  developer?: string | null;
  location?: string | null;
  description?: string | null;
  deliveryDate?: string | null;
  images?: unknown[];
  paymentPlans?: Array<{ label: string; downPaymentPct?: number; installmentYears?: number }>;
  unitsTotal?: number;
  AVAILABLE?: number;
  RESERVED?: number;
  SOLD?: number;
  HELD?: number;
}

export interface UnitDto {
  id: string;
  code: string;
  projectId: string;
  projectName?: string;
  building?: string | null;
  floor?: string | null;
  areaSqm?: number | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  type: string;
  priceEgp: number;
  downPaymentEgp?: number | null;
  status: UnitStatus;
}

export interface TeamUser {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  role: 'COMPANY_ADMIN' | 'MANAGER' | 'SALES';
  status: 'ACTIVE' | 'INACTIVE';
  managerId?: string | null;
  managerName?: string | null;
  mfaEnabled: boolean;
  createdAt: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount?: number;
}

export interface NotificationDto {
  id: string;
  type: string;
  title: string;
  body: string;
  readAt?: string | null;
  createdAt: string;
}

export interface AuditRow {
  id: string;
  action: string;
  entity: string;
  entityId?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  ip?: string | null;
  createdAt: string;
}
