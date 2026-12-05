import { Body, Controller, Delete, Get, Inject, Param, Put, Query, UseGuards } from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import { CurrentViewer, type Viewer } from "../auth/viewer";
import { AdminApi, Authorize } from "../authz/access";
import { type Principal, principalOf } from "../authz/principal";
import { PolicyWriter } from "../authz/policy-writer";
import { TrustedOriginGuard } from "../credentials/trusted-origin.guard";
import { InstanceSettings } from "../settings/instance-settings.service";
import { AdminDirectory } from "./admin-directory";
import {
  AdminErrorDto,
  AdminRoleListDto,
  AdminUserDto,
  AdminUserPageDto,
  AdminUsersQueryDto,
  AssignRoleDto,
  AuditPageDto,
  AuditQueryDto,
  GrantPermissionDto,
  PermissionParamsDto,
  PutSettingDto,
  RevokeQueryDto,
  RoleParamsDto,
  SettingListDto,
  SettingParamsDto,
  SettingStateDto,
} from "./admin.dto";

function actorOf(viewer: Viewer): Principal {
  const principal = principalOf(viewer);

  if (!principal) {
    throw new Error("Authorize guarantees a Principal.");
  }

  return principal;
}

const expiry = (expiresAt: string | null) => (expiresAt === null ? null : new Date(expiresAt));

@ApiTags("admin")
@AdminApi()
@Controller("admin")
@ApiResponse({ status: 401, type: AdminErrorDto, description: "unauthorized" })
@ApiResponse({ status: 403, type: AdminErrorDto, description: "forbidden, or step_up_required: sign in again first" })
@ApiResponse({ status: 429, type: AdminErrorDto, description: "too_many_requests" })
export class AdminController {
  constructor(
    @Inject(AdminDirectory) private readonly directory: AdminDirectory,
    @Inject(PolicyWriter) private readonly writer: PolicyWriter,
    @Inject(InstanceSettings) private readonly settings: InstanceSettings
  ) {}

  @Get("users")
  @Authorize("read", "account")
  @ApiOperation({ operationId: "adminListUsers", summary: "Accounts with their roles and direct grants, oldest first, searched by username or email" })
  @ZodResponse({ status: 200, type: AdminUserPageDto })
  users(@Query() query: AdminUsersQueryDto) {
    return this.directory.users(query);
  }

  @Put("users/:id/roles/:role")
  @Authorize("assign", "role")
  @UseGuards(TrustedOriginGuard)
  @ApiOperation({
    operationId: "adminAssignRole",
    summary: "Give an Account a role, or change its expiry and reason. Only a role whose every permission the actor holds.",
  })
  @ZodResponse({ status: 200, type: AdminUserDto })
  @ApiResponse({ status: 404, type: AdminErrorDto, description: "not_found: no such Account or role" })
  @ApiResponse({ status: 409, type: AdminErrorDto, description: "conflict: would leave no permanent owner" })
  async assignRole(@CurrentViewer() viewer: Viewer, @Param() { id, role }: RoleParamsDto, @Body() body: AssignRoleDto) {
    await this.writer.assignRole(actorOf(viewer), id, role, { expiresAt: expiry(body.expiresAt), reason: body.reason });

    return this.directory.user(id);
  }

  @Delete("users/:id/roles/:role")
  @Authorize("assign", "role")
  @UseGuards(TrustedOriginGuard)
  @ApiOperation({ operationId: "adminRevokeRole", summary: "Take a role away from an Account. Refused when it would leave no permanent owner." })
  @ZodResponse({ status: 200, type: AdminUserDto })
  @ApiResponse({ status: 404, type: AdminErrorDto, description: "not_found: the Account does not hold it" })
  @ApiResponse({ status: 409, type: AdminErrorDto, description: "conflict: would leave no permanent owner" })
  async revokeRole(@CurrentViewer() viewer: Viewer, @Param() { id, role }: RoleParamsDto, @Query() { reason }: RevokeQueryDto) {
    await this.writer.revokeRole(actorOf(viewer), id, role, reason ?? null);

    return this.directory.user(id);
  }

  @Put("users/:id/permissions/:permission")
  @Authorize("grant", "permission")
  @UseGuards(TrustedOriginGuard)
  @ApiOperation({
    operationId: "adminGrantPermission",
    summary: "Allow or deny one permission to one Account directly, replacing any earlier grant of it. Only a permission the actor holds.",
  })
  @ZodResponse({ status: 200, type: AdminUserDto })
  @ApiResponse({ status: 404, type: AdminErrorDto, description: "not_found: no such Account" })
  async grantPermission(
    @CurrentViewer() viewer: Viewer,
    @Param() { id, permission }: PermissionParamsDto,
    @Body() body: GrantPermissionDto
  ) {
    await this.writer.grantPermission(actorOf(viewer), id, permission, {
      effect: body.effect,
      expiresAt: expiry(body.expiresAt),
      reason: body.reason,
    });

    return this.directory.user(id);
  }

  @Delete("users/:id/permissions/:permission")
  @Authorize("grant", "permission")
  @UseGuards(TrustedOriginGuard)
  @ApiOperation({ operationId: "adminRevokePermission", summary: "Remove an Account's direct grant of one permission" })
  @ZodResponse({ status: 200, type: AdminUserDto })
  @ApiResponse({ status: 404, type: AdminErrorDto, description: "not_found: no such grant" })
  async revokePermission(
    @CurrentViewer() viewer: Viewer,
    @Param() { id, permission }: PermissionParamsDto,
    @Query() { reason }: RevokeQueryDto
  ) {
    await this.writer.revokePermission(actorOf(viewer), id, permission, reason ?? null);

    return this.directory.user(id);
  }

  @Get("roles")
  @Authorize("read", "role")
  @ApiOperation({ operationId: "adminListRoles", summary: "Every role with what it allows or denies and how many Accounts hold it" })
  @ZodResponse({ status: 200, type: AdminRoleListDto })
  async roles() {
    return { items: await this.directory.roles() };
  }

  @Get("audit")
  @Authorize("read", "audit")
  @ApiOperation({ operationId: "adminListAudit", summary: "The admin audit log, newest first, filtered by actor id or action" })
  @ZodResponse({ status: 200, type: AuditPageDto })
  audit(@Query() query: AuditQueryDto) {
    return this.directory.audit(query);
  }

  @Get("settings")
  @Authorize("read", "settings")
  @ApiOperation({
    operationId: "adminListSettings",
    summary: "Every instance setting with its value and where it comes from (database, env or default)",
  })
  @ZodResponse({ status: 200, type: SettingListDto })
  async listSettings() {
    return { items: await this.settings.list() };
  }

  @Put("settings/:key")
  @Authorize("write", "settings")
  @UseGuards(TrustedOriginGuard)
  @ApiOperation({
    operationId: "adminPutSetting",
    summary: "Change one instance setting. `version` must be the one read; another admin's change in between answers 409.",
  })
  @ZodResponse({ status: 200, type: SettingStateDto })
  @ApiResponse({ status: 400, description: "the value does not fit the setting" })
  @ApiResponse({ status: 409, type: AdminErrorDto, description: "conflict: changed since it was read" })
  putSetting(@CurrentViewer() viewer: Viewer, @Param() { key }: SettingParamsDto, @Body() body: PutSettingDto) {
    return this.settings.put(viewer, key, body);
  }
}
