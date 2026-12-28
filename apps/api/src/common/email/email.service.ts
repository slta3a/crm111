import { Injectable, Logger } from '@nestjs/common';
import { EnvService } from '../../config/env.service';

/**
 * Email adapter (SMTP via nodemailer, loaded lazily so the dependency is
 * optional at runtime when email is not configured).
 *
 * STATE: PENDING OWNER CONFIGURATION — no email is sent until SMTP_URL and
 * OWNER_NOTIFY_EMAIL are provided by the platform owner. All send attempts
 * are logged and return false instead of throwing, so features degrade
 * cleanly (in-app notifications still work).
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private transporter: import('nodemailer').Transporter | null = null;
  private transporterLoaded = false;

  constructor(private readonly env: EnvService) {}

  get configured(): boolean {
    return Boolean(this.env.smtpUrl);
  }

  /** Notify the platform owner (payment submitted, expiries, contact form). */
  async notifyOwner(subject: string, text: string): Promise<boolean> {
    const to = this.env.ownerNotifyEmail;
    if (!this.env.smtpUrl || !to) {
      this.logger.log(`email pending configuration — would notify owner: "${subject}"`);
      return false;
    }
    return this.send(to, subject, text);
  }

  async send(to: string, subject: string, text: string): Promise<boolean> {
    try {
      const transporter = await this.getTransporter();
      if (!transporter) return false;
      await transporter.sendMail({
        from: 'Insent CRM <no-reply@insent.crm>',
        to,
        subject,
        text,
      });
      return true;
    } catch (err) {
      this.logger.error(`email send failed to ${to}: ${err instanceof Error ? err.message : err}`);
      return false;
    }
  }

  private async getTransporter() {
    if (this.transporterLoaded) return this.transporter;
    this.transporterLoaded = true;
    if (!this.env.smtpUrl) return null;
    const nodemailer = (await import('nodemailer')).default;
    this.transporter = nodemailer.createTransport(this.env.smtpUrl);
    return this.transporter;
  }
}
