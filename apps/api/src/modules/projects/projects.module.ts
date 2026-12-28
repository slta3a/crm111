import { Module } from '@nestjs/common';
import { ProjectsController, UnitsController } from './projects.controller';
import { ProjectsService } from './projects.service';
import { UnitsService } from '../units/units.service';

@Module({
  controllers: [ProjectsController, UnitsController],
  providers: [ProjectsService, UnitsService],
  exports: [UnitsService],
})
export class ProjectsModule {}
