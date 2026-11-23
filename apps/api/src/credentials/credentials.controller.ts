import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { credentialInputSchema, credentialListSchema, credentialStatusSchema, sourceIdSchema } from "@nocturne/schemas";
import type { FastifyReply, FastifyRequest } from "fastify";
import { createZodDto, ZodResponse } from "nestjs-zod";
import { z } from "zod";

import { authLocation } from "../auth/auth";
import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { ApiErrorDto } from "../sources/sources.dto";
import { SourcesService } from "../sources/sources.service";
import { type CookieScope, sessionCookie, sessionIdOf } from "./credential-cookie";
import { credentialOf } from "./credential-input";
import { CredentialVault } from "./credential-vault";
import { TrustedOriginGuard } from "./trusted-origin.guard";

class CredentialStatusDto extends createZodDto(credentialStatusSchema) {}
class CredentialListDto extends createZodDto(credentialListSchema) {}
class CredentialInputDto extends createZodDto(credentialInputSchema) {}
class CredentialParamsDto extends createZodDto(z.object({ source: sourceIdSchema })) {}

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
  async list(@Req() request: FastifyRequest) {
    return { items: await this.vault.statuses(sessionIdOf(request.headers.cookie)) };
  }

  @Post(":source")
  @HttpCode(200)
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
    @Body() { user, key }: CredentialInputDto,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ) {
    const credential = credentialOf(source, user, key);

    await this.sources.verifyCredential(source, credential);

    const { sessionId, status } = await this.vault.connect(
      sessionIdOf(request.headers.cookie),
      source,
      user,
      credential
    );

    void reply.header("set-cookie", sessionCookie(sessionId, this.cookie));

    return status;
  }

  @Delete(":source")
  @HttpCode(204)
  @UseGuards(TrustedOriginGuard)
  @ApiOperation({ operationId: "disconnectCredential", summary: "Forget this visitor's key for a Source" })
  async disconnect(@Param() { source }: CredentialParamsDto, @Req() request: FastifyRequest) {
    await this.vault.disconnect(sessionIdOf(request.headers.cookie), source);
  }
}

