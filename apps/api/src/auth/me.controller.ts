import { Controller, Get } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import { MeDto } from "../preferences/preferences.dto";
import { CurrentViewer, type Viewer } from "./viewer";

@ApiTags("accounts")
@Controller("me")
export class MeController {
  @Get()
  @ApiOperation({
    operationId: "getMe",
    summary: "The Account behind the session cookie, or null for an anonymous visitor",
  })
  @ZodResponse({ status: 200, type: MeDto })
  me(@CurrentViewer() viewer: Viewer) {
    return { account: viewer.account };
  }
}
