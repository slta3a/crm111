import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { JobsService } from './jobs.service';
import { LeadsModule } from '../leads/leads.module';
import { AutomationModule } from '../automation/automation.module';

@Module({
  imports: [ScheduleModule.forRoot(), LeadsModule, AutomationModule],
  providers: [JobsService],
})
export class JobsModule {}
