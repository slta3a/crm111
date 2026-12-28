import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../../common/prisma/prisma.module';
import { AuditService } from '../../common/audit/audit.service';
import { EnvService } from '../../config/env.service';
import { ScopeService } from '../../common/guards/scope.service';
import type { AuthUser } from '../../common/decorators/auth.decorators';
import {
  AiProvider,
  AiProviderError,
  NullAiProvider,
  OpenAiCompatibleProvider,
  REAL_ESTATE_OBJECTIONS,
} from './ai-providers';

export const LogCallSchema = z.object({
  leadId: z.string().optional().nullable(),
  direction: z.enum(['INBOUND', 'OUTBOUND']).default('OUTBOUND'),
  durationSec: z.coerce.number().int().min(0).max(36000).default(0),
  outcome: z.string().max(200).optional().nullable(),
  consentObtained: z.boolean().default(false),
  occurredAt: z.string().datetime().optional(),
  transcript: z.string().max(50000).optional(),
});

export const AnalyzeSchema = z.object({
  kind: z.enum(['SUMMARY', 'SENTIMENT', 'OBJECTION', 'COACHING', 'NEXT_ACTION']),
});

type LogCallDto = z.infer<typeof LogCallSchema>;

@Injectable()
export class AiService {
  private provider: AiProvider;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly env: EnvService,
    private readonly scope: ScopeService,
  ) {
    this.provider =
      env.aiProvider === 'openai-compatible' && env.aiBaseUrl && env.aiApiKey && env.aiModel
        ? new OpenAiCompatibleProvider(env.aiBaseUrl, env.aiApiKey, env.aiModel)
        : new NullAiProvider();
  }

  /** Honest status for the UI: configured / not configured. */
  status() {
    return {
      configured: this.provider.configured,
      provider: this.provider.name,
      capabilities: ['TRANSCRIPTION', 'SUMMARY', 'SENTIMENT', 'OBJECTION', 'COACHING', 'NEXT_ACTION'],
      objectionsCatalog: Object.values(REAL_ESTATE_OBJECTIONS),
    };
  }

  /** Manual call logging (sales can log their own calls). */
  async logCall(dto: LogCallDto, user: AuthUser, ip?: string) {
    const leadId = dto.leadId ?? null;
    if (leadId) {
      const lead = await this.prisma.withTenant(user.tenantId, (tx) =>
        tx.lead.findFirst({ where: { id: leadId, deletedAt: null } }),
      );
      if (!lead) throw new BadRequestException({ code: 'INVALID_LEAD', message: 'Lead not found' });
      const allowed = await this.scope.canAccessLeadOf(user, lead.assignedSalesId);
      if (!allowed) throw new BadRequestException({ code: 'INVALID_LEAD', message: 'Lead not found' });
    }
    const call = await this.prisma.callRecord.create({
      data: {
        tenantId: user.tenantId,
        leadId,
        userId: user.id,
        direction: dto.direction,
        durationSec: dto.durationSec,
        outcome: dto.outcome ?? null,
        consentObtained: dto.consentObtained,
        occurredAt: dto.occurredAt ? new Date(dto.occurredAt) : new Date(),
      },
    });
    if (dto.transcript) {
      await this.prisma.callTranscription.create({
        data: { callRecordId: call.id, text: dto.transcript },
      });
    }
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'call.logged', entity: 'call_record', entityId: call.id,
      after: { durationSec: dto.durationSec, consentObtained: dto.consentObtained }, ip,
    });
    return call;
  }

  async listCalls(user: AuthUser, leadId?: string) {
    return this.prisma.callRecord.findMany({
      where: {
        tenantId: user.tenantId,
        ...(leadId ? { leadId } : {}),
      },
      include: {
        transcription: true,
        lead: { select: { id: true, fullName: true } },
        user: { select: { id: true, fullName: true } },
      },
      orderBy: { occurredAt: 'desc' },
      take: 100,
    });
  }

  /**
   * Run an AI analysis on a call. Without a configured provider the result
   * is a clearly-marked NOT_CONFIGURED row — the UI shows "غير مفعّل" instead
   * of fake output. Never fabricate AI results.
   */
  async analyze(callId: string, kind: 'SUMMARY' | 'SENTIMENT' | 'OBJECTION' | 'COACHING' | 'NEXT_ACTION', user: AuthUser) {
    const call = await this.prisma.callRecord.findFirst({
      where: { id: callId, tenantId: user.tenantId },
      include: { transcription: true },
    });
    if (!call) throw new NotFoundException({ code: 'CALL_NOT_FOUND', message: 'Call not found' });

    if (!this.provider.configured || !call.transcription) {
      const analysis = await this.prisma.aiAnalysis.create({
        data: {
          tenantId: user.tenantId,
          callRecordId: call.id,
          leadId: call.leadId,
          kind,
          provider: 'none',
          status: 'NOT_CONFIGURED',
          result: {
            configured: false,
            message: !call.transcription
              ? 'لا يوجد نص للمكالمة — أضف التفريغ الصوتي أولاً / No transcript available for this call.'
              : 'خدمة الذكاء الاصطناعي غير مفعّلة — ينتظر إعداد المالك لمزوّد الخدمة / AI provider is not configured yet.',
          } as never,
        },
      });
      return { status: 'NOT_CONFIGURED' as const, analysisId: analysis.id, message: (analysis.result as { message: string }).message };
    }

    const prompts: Record<typeof kind, { system: string; input: string }> = {
      SUMMARY: {
        system: 'أنت مساعد عقاري مصري. لخّص المكالمة في نقاط قصيرة بالعربية.',
        input: call.transcription.text,
      },
      SENTIMENT: {
        system: 'قيّم اهتمام العميل العقاري من المحادثة: اهتمام قوي/متوسط/ضعيف مع الأسباب. أجب بالعربية بإيجاز.',
        input: call.transcription.text,
      },
      OBJECTION: {
        system:
          'استخرج الاعتراضات العقارية من المحادثة إن وجدت، من بين: ' +
          Object.values(REAL_ESTATE_OBJECTIONS).join('، ') +
          '. أجب بالعربية بصيغة نقاط.',
        input: call.transcription.text,
      },
      COACHING: {
        system:
          'أنت مدرب مبيعات عقارية مصري. قيّم أداء المندوب في المكالمة (الاستماع، الطرح، التعامل مع الاعتراضات، الإغلاق) واقترح تحسينات عملية. أجب بالعربية.',
        input: call.transcription.text,
      },
      NEXT_ACTION: {
        system: 'اقترح الخطوة التالية الأنسب مع هذا العميل العقاري وسببها. أجب بالعربية في ٣ نقاط كحد أقصى.',
        input: call.transcription.text,
      },
    };

    try {
      const text = await this.provider.analyze(prompts[kind]);
      const analysis = await this.prisma.aiAnalysis.create({
        data: {
          tenantId: user.tenantId,
          callRecordId: call.id,
          leadId: call.leadId,
          kind,
          provider: this.provider.name,
          status: 'DONE',
          result: { text } as never,
        },
      });
      return { status: 'DONE' as const, analysisId: analysis.id, text };
    } catch (err) {
      await this.prisma.aiAnalysis.create({
        data: {
          tenantId: user.tenantId,
          callRecordId: call.id,
          leadId: call.leadId,
          kind,
          provider: this.provider.name,
          status: 'FAILED',
          error: err instanceof AiProviderError ? err.message : 'analysis failed',
        },
      });
      throw new BadRequestException({
        code: 'AI_FAILED',
        message: err instanceof AiProviderError ? err.message : 'AI analysis failed',
      });
    }
  }

  async analyses(user: AuthUser, leadId?: string) {
    return this.prisma.aiAnalysis.findMany({
      where: { tenantId: user.tenantId, ...(leadId ? { leadId } : {}) },
      include: { callRecord: { select: { id: true, occurredAt: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}
