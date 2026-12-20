import { Module } from '@nestjs/common';
import { LaunchModule } from '../platform/launch.module';
import { DocumentAccessController } from '../workflows/document-access.controller';
import { AssetsService } from './assets.service';
import { IssueService } from './issue.service';
import { StudioAdminController, StudioController } from './studio.controller';
import { StudioService } from './studio.service';

/** Sharing lives here because links can also point to an issued personalized document. */
@Module({
  imports: [LaunchModule],
  controllers: [StudioController, StudioAdminController, DocumentAccessController],
  providers: [StudioService, AssetsService, IssueService],
})
export class StudioModule {}
