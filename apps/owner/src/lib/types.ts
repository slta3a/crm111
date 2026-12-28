/**
 * Owner console API DTOs (docs/API.md §9).
 * The contract lists field semantics, not full JSON shapes, so every optional
 * field is tolerated at render time with a "—" fallback.
 */

export type CompanyStatus = 'TRIAL' | 'ACTIVE' | 'SUSPENDED' | 'EXPIRED';
export type PaymentStatus = 'PENDING' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED';

export interface SubscriptionInfo {
  plan?: string | null;
  planName?: string | null;
  status?: CompanyStatus | string | null;
  expiresAt?: string | null;
  months?: number | null;
}

export interface UsageInfo {
  users?: number | null;
  units?: number | null;
  storageMb?: number | null;
}

export interface Company {
  id: string;
  name: string;
  ownerName?: string | null;
  ownerEmail?: string | null;
  email?: string | null;
  phone?: string | null;
  status: CompanyStatus;
  createdAt?: string | null;
  subscription?: SubscriptionInfo | null;
  usage?: UsageInfo | null;
  /* flat fallbacks in case the API inlines subscription/usage fields */
  plan?: string | null;
  expiresAt?: string | null;
  users?: number | null;
  units?: number | null;
  storageMb?: number | null;
}

export interface CompanyUser {
  id: string;
  fullName?: string | null;
  name?: string | null;
  email?: string | null;
  role?: string | null;
  status?: string | null;
  createdAt?: string | null;
  lastLoginAt?: string | null;
}

export interface Payment {
  id: string;
  companyId?: string | null;
  companyName?: string | null;
  plan?: string | null;
  planId?: string | null;
  months?: number | null;
  amount?: number | null;
  totalAmount?: number | null;
  referenceNumber?: string | null;
  reference?: string | null;
  receiptId?: string | null;
  hasReceipt?: boolean | null;
  receiptUploadedAt?: string | null;
  status: PaymentStatus;
  createdAt?: string | null;
  updatedAt?: string | null;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
  reason?: string | null;
  discountSnapshot?: Record<string, unknown> | null;
}

export interface CompanyDetail extends Omit<Company, 'users'> {
  users?: CompanyUser[] | null;
  payments?: Payment[] | null;
}

export interface ExpiringCompany {
  companyId?: string | null;
  id?: string | null;
  name: string;
  plan?: string | null;
  expiresAt?: string | null;
  status?: CompanyStatus | string | null;
}

export interface DashboardStats {
  totalCompanies?: number | null;
  companies?: number | null;
  activeSubscriptions?: number | null;
  active?: number | null;
  trials?: number | null;
  expired?: number | null;
  suspended?: number | null;
  pendingPayments?: number | null;
  pending?: number | null;
  totalUsers?: number | null;
  users?: number | null;
  totalUnits?: number | null;
  units?: number | null;
  storageMb?: number | null;
  storage?: number | null;
  mrr?: number | null;
  expiringSoon?: ExpiringCompany[] | null;
}

export interface AuditEntry {
  id?: string | number | null;
  action: string;
  entity?: string | null;
  entityId?: string | null;
  entityLabel?: string | null;
  actorEmail?: string | null;
  actorName?: string | null;
  ip?: string | null;
  createdAt?: string | null;
  createdAtLabel?: string | null;
}

export interface OwnerUser {
  id?: string | null;
  email?: string | null;
  name?: string | null;
  fullName?: string | null;
}

export interface OwnerMe {
  user?: OwnerUser | null;
  email?: string | null;
}

export interface PageInfo {
  page: number;
  totalPages: number;
  total: number;
}

export interface Paginated<T> {
  items: T[];
  info: PageInfo;
}

/**
 * Tolerant pagination extraction: accepts
 * `{items, meta:{page,pageSize,total,totalPages}}`, `{items, page, total,
 * totalPages}` or a bare array.
 */
export function extractPagination<T>(data: unknown, fallbackPage = 1): Paginated<T> {
  if (Array.isArray(data)) {
    return { items: data as T[], info: { page: 1, totalPages: 1, total: data.length } };
  }
  if (!data || typeof data !== 'object') {
    return { items: [], info: { page: fallbackPage, totalPages: 1, total: 0 } };
  }
  const obj = data as Record<string, unknown>;
  const meta = (obj.meta ?? {}) as Record<string, unknown>;
  const items = (obj.items ?? obj.results ?? obj.data ?? obj.payments ?? []) as T[];
  const total = Number(meta.total ?? obj.total ?? items.length ?? 0);
  const page = Number(meta.page ?? obj.page ?? fallbackPage ?? 1);
  const pageSize = Number(meta.pageSize ?? obj.pageSize ?? 20) || 20;
  const totalPages =
    Number(meta.totalPages ?? obj.totalPages) ||
    (total > 0 ? Math.ceil(total / pageSize) : 1);
  return {
    items,
    info: {
      page,
      totalPages: Math.max(1, totalPages),
      total: Number.isFinite(total) ? total : items.length,
    },
  };
}
