import { Global, Module } from '@nestjs/common';
import { CryptoService } from './crypto/crypto.service';
import { StorageService } from './storage/storage.service';
import { EmailService } from './email/email.service';
import { AuditService } from './audit/audit.service';
import { NotificationService } from './notifications/notification.service';
import { ScopeService } from './guards/scope.service';
import { QueueService } from './queue/queue.service';

/** Shared cross-module infrastructure. */
@Global()
@Module({
  providers: [CryptoService, StorageService, EmailService, AuditService, NotificationService, ScopeService, QueueService],
  exports: [CryptoService, StorageService, EmailService, AuditService, NotificationService, ScopeService, QueueService],
})
export class CommonModule {}
