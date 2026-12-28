import { Module } from '@nestjs/common';
import { AutomationsController } from './automation.controller';
import { AutomationService } from './automation.service';
import { LeadsModule } from '../leads/leads.module';
import { TasksModule } from '../tasks/tasks.module';

@Module({
  imports: [LeadsModule, TasksModule],
  controllers: [AutomationsController],
  providers: [AutomationService],
  exports: [AutomationService],
})
export class AutomationModule {}
