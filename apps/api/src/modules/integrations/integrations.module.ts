import { Module } from '@nestjs/common';
import { IntegrationsController, WebhookController } from './integrations.controller';
import { IntegrationsService } from './integrations.service';
import { LeadsModule } from '../leads/leads.module';

@Module({
  imports: [LeadsModule],
  controllers: [IntegrationsController, WebhookController],
  providers: [IntegrationsService],
})
export class IntegrationsModule {}
