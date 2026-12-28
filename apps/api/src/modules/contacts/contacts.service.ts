import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { normalizeEgyptianPhone } from '@insent/shared';
import { PrismaService } from '../../common/prisma/prisma.module';
import { NotificationService } from '../../common/notifications/notification.service';
import { EmailService } from '../../common/email/email.service';

export const ContactSubmissionSchema = z.object({
  name: z.string().max(120).optional(),
  email: z.string().email().max(255),
  phone: z.string().min(8).max(20),
  companyName: z.string().max(120).optional(),
  industry: z.string().max(80).optional(),
  employees: z.string().max(40).optional(),
  message: z.string().max(2000).optional(),
  // honeypot — bots fill it, humans never see it
  companyWebsite: z.string().max(0).optional(),
});

type ContactDto = z.infer<typeof ContactSubmissionSchema>;

/** Public landing-page contact form (no auth, rate-limited, honeypot). */
@Injectable()
export class ContactsService {
  private readonly logger = new Logger(ContactsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
    private readonly email: EmailService,
  ) {}

  async submit(dto: ContactDto, meta: { ip?: string; userAgent?: string }) {
    if (dto.companyWebsite) {
      // honeypot triggered — pretend success, store nothing
      this.logger.warn(`honeypot contact submission blocked (${meta.ip})`);
      return { ok: true as const };
    }
    if (!normalizeEgyptianPhone(dto.phone)) {
      throw new BadRequestException({
        code: 'INVALID_PHONE',
        message: 'رقم الهاتف غير صالح — أدخل رقم محمول مصري صحيح',
      });
    }

    const submission = await this.prisma.contactSubmission.create({
      data: {
        name: dto.name ?? null,
        email: dto.email,
        phone: dto.phone,
        companyName: dto.companyName ?? null,
        industry: dto.industry ?? null,
        employees: dto.employees ?? null,
        message: dto.message ?? null,
        ip: meta.ip,
        userAgent: meta.userAgent?.slice(0, 300),
      },
    });

    await this.notifications.notifyOwner({
      type: 'SYSTEM',
      title: 'New contact form submission',
      body: `${dto.name ?? 'Unknown'} (${dto.email}) — ${dto.companyName ?? 'no company'}`,
      entity: 'contact_submission',
      entityId: submission.id,
    });
    await this.email.notifyOwner(
      'Insent CRM — new contact form submission',
      `Name: ${dto.name ?? '-'}\nEmail: ${dto.email}\nPhone: ${dto.phone}\nCompany: ${dto.companyName ?? '-'}\nEmployees: ${dto.employees ?? '-'}\n\n${dto.message ?? ''}`,
    );
    return { ok: true as const };
  }
}
