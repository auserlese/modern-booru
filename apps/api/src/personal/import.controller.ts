import { Body, Controller, HttpCode, Inject, Post } from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import { UserRateLimit } from "../auth/user-rate-limit";
import { CurrentViewer, type Viewer } from "../auth/viewer";
import { Authorize } from "../authz/access";
import { SourceError } from "../sources/errors";
import { accountIdOf } from "./account-id";
import { BlacklistService } from "./blacklist.service";
import { CollectionsService } from "./collections.service";
import { ImportLocalDto, ImportResultDto, PersonalErrorDto } from "./personal.dto";

@ApiTags("import")
@Controller("import")
@ApiResponse({ status: 401, type: PersonalErrorDto, description: "unauthorized" })
export class ImportController {
  constructor(
    @Inject(CollectionsService) private readonly collections: CollectionsService,
    @Inject(BlacklistService) private readonly blacklist: BlacklistService
  ) {}

  @Post("local")
  @HttpCode(200)
  @Authorize("use", "personal-data")
  @UserRateLimit({ name: "import", max: 30, windowSeconds: 60 })
  @ApiOperation({
    operationId: "importLocalData",
    summary: "Add what an anonymous browser kept (favorite Post ids and Blacklist entries) to this Account. Safe to repeat.",
  })
  @ZodResponse({ status: 200, type: ImportResultDto })
  async importLocal(@CurrentViewer() viewer: Viewer, @Body() body: ImportLocalDto) {
    const accountId = accountIdOf(viewer);
    let blacklistAdded = 0;
    let blacklistSkipped = 0;

    for (const entry of body.blacklist) {
      try {
        // oxlint-disable-next-line no-await-in-loop
        await this.blacklist.add(accountId, entry);
        blacklistAdded += 1;
      } catch (error) {
        if (!(error instanceof SourceError)) {
          throw error;
        }

        blacklistSkipped += 1;
      }
    }

    const favorites = await this.collections.importFavorites(viewer, accountId, body.favorites);

    return {
      favoritesAdded: favorites.added,
      favoritesSkipped: favorites.skipped,
      blacklistAdded,
      blacklistSkipped,
    };
  }
}
