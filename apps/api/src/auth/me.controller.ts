import { Controller, Get, Inject } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import { MeDto } from "../preferences/preferences.dto";
import { PreferencesService } from "../preferences/preferences.service";
import { CurrentViewer, type Viewer } from "./viewer";

@ApiTags("accounts")
@Controller("me")
export class MeController {
  constructor(@Inject(PreferencesService) private readonly preferences: PreferencesService) {}

  @Get()
  @ApiOperation({
    operationId: "getMe",
    summary: "The Account behind the session cookie with its Preferences, both null for an anonymous visitor",
  })
  @ZodResponse({ status: 200, type: MeDto })
  async me(@CurrentViewer() viewer: Viewer) {
    return {
      account: viewer.account,
      preferences: viewer.account ? await this.preferences.get(viewer.account.id) : null,
    };
  }
}
