import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import {
  credentialInputSchema,
  credentialListSchema,
  credentialStatusSchema,
  credentialStorageSchema,
  sourceIdSchema,
} from "@nocturne/schemas";
import type { FastifyReply, FastifyRequest } from "fastify";
import { createZodDto, ZodResponse } from "nestjs-zod";
import { z } from "zod";

import { authLocation } from "../auth/auth";
import { UserRateLimit } from "../auth/user-rate-limit";
import { CurrentViewer, type Viewer } from "../auth/viewer";
import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { SourceError } from "../sources/errors";
import { ApiErrorDto } from "../sources/sources.dto";
import { ActionsService } from "../writeback/actions.service";
import { SourcesService } from "../sources/sources.service";
import { type CookieScope, sessionCookie, sessionIdOf } from "./credential-cookie";
import { credentialOf } from "./credential-input";
import { CredentialVault } from "./credential-vault";
import { SavedCredentials } from "./saved-credentials";
import { TrustedOriginGuard } from "./trusted-origin.guard";

class CredentialStatusDto extends createZodDto(credentialStatusSchema) {}
class CredentialListDto extends createZodDto(credentialListSchema) {}
class CredentialInputDto extends createZodDto(credentialInputSchema) {}
class CredentialParamsDto extends createZodDto(z.object({ source: sourceIdSchema })) {}
class ForgetQueryDto extends createZodDto(
  z.object({ storage: credentialStorageSchema.default("all") })
) {}

/**
 * The ephemeral Credential flow (ADR 0005). A key is tested against its Source before it is kept, lives in
 * Redis behind an opaque cookie, and is never sent back: every answer here carries the user label and times only.
 */
@ApiTags("credentials")
@Controller("credentials")
export class CredentialsController {
  private readonly cookie: CookieScope;

  constructor(
    @Inject(CredentialVault) private readonly vault: CredentialVault,
    @Inject(SourcesService) private readonly sources: SourcesService,
    @Inject(SavedCredentials) private readonly saved: SavedCredentials,
    @Inject(ActionsService) private readonly actions: ActionsService,
    @Inject(ENV) env: Pick<Env, "AUTH_PUBLIC_URL">
  ) {
    const { prefix, secure } = authLocation(env.AUTH_PUBLIC_URL);

    this.cookie = { path: prefix || "/", secure };
  }

  @Get()
  @ApiOperation({
    operationId: "listCredentials",
    summary: "The Sources this visitor has connected, without their keys",
  })
  @ZodResponse({ status: 200, type: CredentialListDto })
  async list(@Req() request: FastifyRequest, @CurrentViewer() viewer: Viewer) {
    return {
      items: await this.vault.statuses(sessionIdOf(request.headers.cookie), viewer.account?.id ?? null),
      savingEnabled: this.saved.enabled,
    };
  }

  @Post(":source")
  @HttpCode(200)
  // Each call spends a request on the Source to test the key, so one address may not drive that without limit.
  @UserRateLimit({ name: "credentials", max: 20, windowSeconds: 60, by: "client" })
  @UseGuards(TrustedOriginGuard)
  @ApiOperation({
    operationId: "connectCredential",
    summary: "Test a key against its Source and keep it for this session",
  })
  @ZodResponse({ status: 200, type: CredentialStatusDto })
  @ApiResponse({ status: 403, type: ApiErrorDto, description: "forbidden: the Source refused the key" })
  @ApiResponse({ status: 422, type: ApiErrorDto, description: "credentials_unsupported" })
  async connect(
    @Param() { source }: CredentialParamsDto,
    @Body() { user, key, save }: CredentialInputDto,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @CurrentViewer() viewer: Viewer
  ) {
    const account = viewer.account?.id ?? null;

    if (save && !account) {
      throw new SourceError("unauthorized", "Sign in to keep a key on your account.");
    }

    if (save && !this.saved.enabled) {
      throw new SourceError("saving_unavailable", "This server cannot keep keys; it has no master key.");
    }

    const credential = credentialOf(source, user, key);

    await this.sources.verifyCredential(source, credential);

    const current = sessionIdOf(request.headers.cookie);

    if (save && account) {
      await this.saved.save(account, source, user, credential);
      // The saved key now speaks for this Source; a session key left behind would shadow it.
      await this.vault.disconnect(current, source);
      await this.actions.credentialsAdded(account, source, null);

      const status = (await this.saved.list(account)).find((item) => item.source === source);

      if (!status) {
        throw new Error("A Credential just saved is missing.");
      }

      return status;
    }

    const { sessionId, status } = await this.vault.connect(current, source, user, credential);

    void reply.header("set-cookie", sessionCookie(sessionId, this.cookie));

    if (account) {
      await this.actions.credentialsAdded(account, source, sessionId);
    }

    return status;
  }

  @Delete(":source")
  @HttpCode(204)
  @UseGuards(TrustedOriginGuard)
  @ApiOperation({ operationId: "disconnectCredential", summary: "Forget this visitor's key for a Source (the session key, the saved key, or both)" })
  async disconnect(
    @Param() { source }: CredentialParamsDto,
    @Query() { storage }: ForgetQueryDto,
    @Req() request: FastifyRequest,
    @CurrentViewer() viewer: Viewer
  ) {
    if (storage !== "saved") {
      await this.vault.disconnect(sessionIdOf(request.headers.cookie), source);
    }

    if (storage !== "session" && viewer.account) {
      await this.saved.remove(viewer.account.id, source);
    }
  }
}

