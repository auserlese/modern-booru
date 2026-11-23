import { Module } from "@nestjs/common";

import { SourcesModule } from "../sources/sources.module";
import { CollectionsController } from "./collections.controller";
import { CollectionsService } from "./collections.service";
import { ImportController } from "./import.controller";
import { SavedSearchesController } from "./saved-searches.controller";
import { SavedSearchesService } from "./saved-searches.service";

/** Collections need SourcesModule for snapshots; nothing there imports this module. */
@Module({
  imports: [SourcesModule],
  controllers: [CollectionsController, SavedSearchesController, ImportController],
  providers: [CollectionsService, SavedSearchesService],
})
export class PersonalModule {}
