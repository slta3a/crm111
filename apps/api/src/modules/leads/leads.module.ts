import { Module } from '@nestjs/common';
import { LeadsController } from './leads.controller';
import { LeadsService } from './leads.service';
import { LeadImportExportService } from './lead-import-export.service';
import { DistributionService } from './distribution.service';

@Module({
  controllers: [LeadsController],
  providers: [LeadsService, LeadImportExportService, DistributionService],
  exports: [LeadsService, LeadImportExportService, DistributionService],
})
export class LeadsModule {}
