import { Controller, Get, Inject } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import { MeDto } from "../preferences/preferences.dto";
import { PreferencesService } from "../preferences/preferences.service";
import { Authorizer } from "../authz/authorizer";
import { principalOf } from "../authz/principal";
import { CurrentViewer, type Viewer } from "./viewer";
import { Public } from "../authz/access";

@ApiTags("accounts")
@Public()
@Controller("me")
export class MeController {
  constructor(
    @Inject(PreferencesService) private readonly preferences: PreferencesService,
    @Inject(Authorizer) private readonly authorizer: Authorizer
  ) {}

  @Get()
  @ApiOperation({
    operationId: "getMe",
    summary:
      "The Account behind the session cookie with its Preferences, both null for an anonymous visitor, and the CASL rules of what it may do",
  })
  @ZodResponse({ status: 200, type: MeDto })
  async me(@CurrentViewer() viewer: Viewer) {
    const [preferences, { version, rules }, safeModeLocked] = await Promise.all([
      viewer.account ? this.preferences.get(viewer.account.id) : null,
      this.authorizer.permissionsFor(principalOf(viewer)),
      this.preferences.lockFor(viewer.account?.id ?? null),
    ]);

    return {
      account: viewer.account,
      preferences,
      permissions: { version, rules },
      safeModeLocked,
    };
  }
}
