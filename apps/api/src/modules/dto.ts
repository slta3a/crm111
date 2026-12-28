import { z } from 'zod';
import { PhoneSchema } from './auth/dto';
import { LEAD_STATUSES, DEAL_STAGES } from '@insent/shared';
import type { LeadStatus, DealStage } from '@insent/shared';

export const UnitTypeSchema = z.enum([
  'APARTMENT', 'VILLA', 'TOWNHOUSE', 'DUPLEX', 'STUDIO',
  'PENTHOUSE', 'CHALET', 'COMMERCIAL', 'ADMINISTRATIVE', 'LAND', 'OTHER',
]);
export const PrioritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);
export const LeadStatusSchema = z.enum([...LEAD_STATUSES] as [LeadStatus, ...LeadStatus[]]);
export const DealStageSchema = z.enum([...DEAL_STAGES] as [DealStage, ...DealStage[]]);
export const RoleSchema = z.enum(['COMPANY_ADMIN', 'MANAGER', 'SALES']);
export const IdSchema = z.string().min(1);
export const DateIsoSchema = z.string().datetime();
export const DateOnlySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// ------------------------------------------------------------------- leads

export const CreateLeadSchema = z.object({
  fullName: z.string().min(2).max(120),
  phone: z.string().min(8).max(20),
  email: z.string().email().optional().nullable(),
  budgetEgp: z.number().nonnegative().optional().nullable(),
  preferredLocation: z.string().max(120).optional().nullable(),
  preferredUnitType: UnitTypeSchema.optional().nullable(),
  projectId: IdSchema.optional().nullable(),
  sourceKey: z.string().min(1).default('manual'),
  campaignId: IdSchema.optional().nullable(),
  assignedSalesId: IdSchema.optional().nullable(),
  priority: PrioritySchema.default('MEDIUM'),
  notes: z.string().max(2000).optional(),
  status: LeadStatusSchema.optional(), // defaults NEW; used by imports
});

export const UpdateLeadSchema = z.object({
  fullName: z.string().min(2).max(120).optional(),
  email: z.string().email().optional().nullable(),
  budgetEgp: z.number().nonnegative().optional().nullable(),
  preferredLocation: z.string().max(120).optional().nullable(),
  preferredUnitType: UnitTypeSchema.optional().nullable(),
  projectId: IdSchema.optional().nullable(),
  campaignId: IdSchema.optional().nullable(),
  priority: PrioritySchema.optional(),
  lostReason: z.string().max(200).optional().nullable(),
  nextFollowUpAt: DateIsoSchema.optional().nullable(),
  status: LeadStatusSchema.optional(),
});

export const AssignLeadSchema = z.object({
  userId: IdSchema,
  reason: z.string().max(200).optional(),
});

export const LeadQuerySchema = z.object({
  q: z.string().max(80).optional(),
  status: LeadStatusSchema.optional(),
  priority: PrioritySchema.optional(),
  sourceId: IdSchema.optional(),
  projectId: IdSchema.optional(),
  assignedTo: IdSchema.optional(),
  unassigned: z.enum(['true', 'false']).optional(),
  overdue: z.enum(['true', 'false']).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sort: z
    .enum(['createdAt_desc', 'createdAt_asc', 'nextFollowUpAt_asc', 'priority_desc', 'lastContactedAt_desc'])
    .default('createdAt_desc'),
  view: z.enum(['table', 'kanban']).default('table'),
});

export const BulkLeadSchema = z.object({
  ids: z.array(IdSchema).min(1).max(200),
  action: z.enum(['assign', 'status', 'delete']),
  userId: IdSchema.optional(),
  status: LeadStatusSchema.optional(),
  reason: z.string().max(200).optional(),
});

export const CreateNoteSchema = z.object({
  body: z.string().min(1).max(2000),
});

export const MergeLeadsSchema = z.object({
  sourceId: IdSchema,
  targetId: IdSchema,
}).refine((v) => v.sourceId !== v.targetId, { message: 'source and target must differ' });

// ------------------------------------------------------------------- tasks

export const TaskTypeSchema = z.enum([
  'FOLLOW_UP_CALL', 'SITE_VISIT', 'MEETING', 'REMINDER', 'RECOVERY', 'OTHER',
]);
export const TaskStatusSchema = z.enum(['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED']);

export const CreateTaskSchema = z.object({
  title: z.string().min(2).max(200),
  description: z.string().max(2000).optional().nullable(),
  type: TaskTypeSchema.default('FOLLOW_UP_CALL'),
  priority: PrioritySchema.default('MEDIUM'),
  leadId: IdSchema.optional().nullable(),
  assigneeId: IdSchema.optional(), // defaults to self
  dueAt: DateIsoSchema,
});

export const UpdateTaskSchema = z.object({
  title: z.string().min(2).max(200).optional(),
  description: z.string().max(2000).optional().nullable(),
  priority: PrioritySchema.optional(),
  status: TaskStatusSchema.optional(),
  dueAt: DateIsoSchema.optional(),
  assigneeId: IdSchema.optional(),
});

export const TaskQuerySchema = z.object({
  bucket: z.enum(['today', 'overdue', 'upcoming', 'all', 'completed']).default('today'),
  assigneeId: IdSchema.optional(),
  status: TaskStatusSchema.optional(),
  type: TaskTypeSchema.optional(),
  leadId: IdSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

// ---------------------------------------------------------------- calendar

export const CalendarTypeSchema = z.enum(['SITE_VISIT', 'CUSTOMER_MEETING', 'FOLLOW_UP_CALL', 'REMINDER', 'OTHER']);

export const CreateEventSchema = z.object({
  title: z.string().min(2).max(200),
  type: CalendarTypeSchema.default('OTHER'),
  leadId: IdSchema.optional().nullable(),
  startsAt: DateIsoSchema,
  endsAt: DateIsoSchema,
  location: z.string().max(200).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  reminderMinutes: z.coerce.number().int().min(0).max(10080).optional(),
});

export const UpdateEventSchema = CreateEventSchema.partial();

export const CalendarQuerySchema = z.object({
  from: DateIsoSchema,
  to: DateIsoSchema,
});

// ---------------------------------------------------------------- projects

export const CreateProjectSchema = z.object({
  name: z.string().min(2).max(160),
  developer: z.string().max(160).optional().nullable(),
  location: z.string().max(160).optional().nullable(),
  description: z.string().max(2000).optional().nullable(),
  deliveryDate: DateOnlySchema.optional().nullable(),
  paymentPlans: z.array(z.object({
    label: z.string().max(120),
    downPaymentPct: z.number().min(0).max(100),
    installmentYears: z.number().min(0).max(20),
    notes: z.string().max(200).optional().nullable(),
  })).optional().nullable(),
});

export const UpdateProjectSchema = CreateProjectSchema.partial();

// ------------------------------------------------------------------- units

export const UnitStatusSchema = z.enum(['AVAILABLE', 'RESERVED', 'SOLD', 'HELD']);

export const CreateUnitSchema = z.object({
  projectId: IdSchema,
  code: z.string().min(1).max(40),
  building: z.string().max(40).optional().nullable(),
  floor: z.string().max(40).optional().nullable(),
  areaSqm: z.number().positive().optional().nullable(),
  bedrooms: z.number().int().min(0).max(20).optional().nullable(),
  bathrooms: z.number().int().min(0).max(20).optional().nullable(),
  type: UnitTypeSchema.default('APARTMENT'),
  priceEgp: z.number().positive(),
  downPaymentEgp: z.number().nonnegative().optional().nullable(),
  installmentPlan: z.record(z.unknown()).optional().nullable(),
});

export const UpdateUnitSchema = CreateUnitSchema.partial().omit({ projectId: true }).extend({
  status: UnitStatusSchema.optional(),
});

export const ReserveUnitSchema = z.object({
  leadId: IdSchema,
  hold: z.boolean().default(false),
});

// ----------------------------------------------------------------- pipeline

export const CreateDealSchema = z.object({
  title: z.string().min(2).max(200),
  leadId: IdSchema.optional().nullable(),
  projectId: IdSchema.optional().nullable(),
  unitId: IdSchema.optional().nullable(),
  valueEgp: z.number().positive(),
  stage: DealStageSchema.default('NEW'),
  probability: z.coerce.number().int().min(0).max(100).default(10),
  expectedCloseAt: DateIsoSchema.optional().nullable(),
  salesUserId: IdSchema,
});

export const UpdateDealSchema = z.object({
  title: z.string().min(2).max(200).optional(),
  valueEgp: z.number().positive().optional(),
  probability: z.coerce.number().int().min(0).max(100).optional(),
  expectedCloseAt: DateIsoSchema.optional().nullable(),
  salesUserId: IdSchema.optional(),
  unitId: IdSchema.optional().nullable(),
  lostReason: z.string().max(200).optional().nullable(),
});

export const MoveDealSchema = z.object({
  stage: DealStageSchema,
  lostReason: z.string().max(200).optional().nullable(),
});

// ---------------------------------------------------------------- campaigns

export const CreateCampaignSchema = z.object({
  name: z.string().min(2).max(120),
  sourceId: IdSchema,
  externalRef: z.string().max(120).optional().nullable(),
  meta: z.record(z.unknown()).optional().nullable(),
});

export const UpdateCampaignSchema = CreateCampaignSchema.partial().extend({
  status: z.enum(['ACTIVE', 'PAUSED', 'ENDED']).optional(),
});
