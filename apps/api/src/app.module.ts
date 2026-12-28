import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { JwtModule } from '@nestjs/jwt';
import { EnvModule, EnvService } from './config/env.service';
import { PrismaModule } from './common/prisma/prisma.module';
import { CommonModule } from './common/common.module';
import { JwtAuthGuard, PermissionsGuard } from './common/guards/jwt-auth.guard';
import { QueueService } from './common/queue/queue.service';

import { AuthModule } from './modules/auth/auth.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { UsersModule } from './modules/users/users.module';
import { LeadsModule } from './modules/leads/leads.module';
import { PipelineModule } from './modules/pipeline/pipeline.module';
import { TasksModule } from './modules/tasks/tasks.module';
import { CalendarModule } from './modules/calendar/calendar.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { CampaignsModule } from './modules/campaigns/campaigns.module';
import { IntegrationsModule } from './modules/integrations/integrations.module';
import { AutomationModule } from './modules/automation/automation.module';
import { GoalsModule } from './modules/goals/goals.module';
import { ReportsModule } from './modules/reports/reports.module';
import { AiModule } from './modules/ai/ai.module';
import { BillingModule } from './modules/billing/billing.module';
import { AuditModule } from './modules/audit/audit.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { ContactsModule } from './modules/contacts/contacts.module';
import { SupportModule } from './modules/support/support.module';
import { HealthModule } from './modules/health/health.module';
import { JobsModule } from './modules/jobs/jobs.module';

@Module({
  imports: [
    // global infrastructure ------------------------------------------------
    EnvModule,
    PrismaModule,
    CommonModule,
    ThrottlerModule.forRoot([
      // default generous per-IP budget; auth endpoints override tighter
      { name: 'default', ttl: 60_000, limit: 300 },
    ]),
    JwtModule.registerAsync({
      global: true,
      useFactory: (env: EnvService) => ({ secret: env.jwtAccessSecret }),
      inject: [EnvService],
    }),

    // feature modules ------------------------------------------------------
    AuthModule,
    TenantsModule,
    UsersModule,
    LeadsModule,
    PipelineModule,
    TasksModule,
    CalendarModule,
    ProjectsModule,
    CampaignsModule,
    IntegrationsModule,
    AutomationModule,
    GoalsModule,
    ReportsModule,
    AiModule,
    BillingModule,
    AuditModule,
    NotificationsModule,
    ContactsModule,
    SupportModule,
    HealthModule,
    JobsModule,
  ],
  providers: [
    // Rate limiting is disabled in the test environment: integration suites
    // legitimately issue many logins per minute (lockout & session tests).
    ...(process.env.NODE_ENV === 'test'
      ? []
      : [{ provide: APP_GUARD, useClass: ThrottlerGuard }]),
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    QueueService,
  ],
})
export class AppModule {}
