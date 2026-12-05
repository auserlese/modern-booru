import {
  zAdminAssignRoleResponse,
  zAdminGrantPermissionResponse,
  zAdminListAuditResponse,
  zAdminListRolesResponse,
  zAdminListSettingsResponse,
  zAdminListUsersResponse,
  zAdminPutSettingResponse,
  zAdminRevokePermissionResponse,
  zAdminRevokeRoleResponse,
  zGetMeResponse,
} from "@unibooru/api-client";
import wretch from "wretch";
import { z } from "zod";

import { http, NetworkError, ResponseParseError } from "~/shared/api";
import { apiFetch } from "~/shared/api/server-transport";

import { AdminError, parseAdminErrorBody } from "./admin-error";
import type { GrantInput, RoleAssignment, SettingChange } from "./contract";

const adminFetch = (input: string, init?: RequestInit): Promise<Response> =>
  import.meta.env.DEV
    ? import("./dev-mock/mock-fetch").then(({ mockFetch }) => mockFetch(input, init, apiFetch))
    : apiFetch(input, init);

const admin = http.fetchPolyfill(adminFetch);

type Sendable = { res: () => Promise<Response> };

const isAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

async function send(call: Sendable): Promise<Response> {
  try {
    return await call.res();
  } catch (error: unknown) {
    if (error instanceof wretch.WretchError) {
      throw new AdminError(error.status, error.response.statusText, parseAdminErrorBody(error.message));
    }

    if (isAbort(error)) {
      throw error;
    }

    throw new NetworkError(error);
  }
}

async function read<TSchema extends z.ZodType>(schema: TSchema, call: Sendable): Promise<z.output<TSchema>> {
  const response = await send(call);
  const parsed = schema.safeParse(await response.json().catch(() => undefined));

  if (!parsed.success) {
    throw new ResponseParseError(
      `The response does not match the expected shape: ${z.prettifyError(parsed.error)}`,
      parsed.error.issues
    );
  }

  return parsed.data;
}

const path = (...segments: string[]) => segments.map(encodeURIComponent).join("/");

const query = (params: Record<string, string | number | undefined>) =>
  Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== ""));

type Signal = { signal?: AbortSignal };

/** `/me`, read the same way `entities/account` reads it, for the CASL rules it carries. */
export const getMe = ({ signal }: Signal = {}) => read(zGetMeResponse, http.options({ signal }).get("/me"));

export const getSettings = ({ signal }: Signal = {}) =>
  read(zAdminListSettingsResponse, admin.options({ signal }).get("/admin/settings"));

export const putSetting = ({ key, value, version }: SettingChange) =>
  read(zAdminPutSettingResponse, admin.url(`/admin/settings/${path(key)}`).json({ value, version }).put());

export const USERS_PAGE_SIZE = 25;

export const getUsers = ({
  q,
  page,
  pageSize = USERS_PAGE_SIZE,
  signal,
}: Signal & { q: string; page: number; pageSize?: number }) =>
  read(zAdminListUsersResponse, admin.options({ signal }).query(query({ q, page, pageSize })).get("/admin/users"));

export const assignRole = (id: string, role: string, assignment: RoleAssignment) =>
  read(zAdminAssignRoleResponse, admin.url(`/admin/users/${path(id, "roles", role)}`).json(assignment).put());

export const revokeRole = (id: string, role: string) =>
  read(zAdminRevokeRoleResponse, admin.url(`/admin/users/${path(id, "roles", role)}`).delete());

export const grantPermission = (id: string, { permission, ...grant }: GrantInput) =>
  read(
    zAdminGrantPermissionResponse,
    admin.url(`/admin/users/${path(id, "permissions", permission)}`).json(grant).put()
  );

export const revokePermission = (id: string, permission: string) =>
  read(zAdminRevokePermissionResponse, admin.url(`/admin/users/${path(id, "permissions", permission)}`).delete());

export const getRoles = ({ signal }: Signal = {}) =>
  read(zAdminListRolesResponse, admin.options({ signal }).get("/admin/roles"));

export const getAudit = ({
  actor,
  action,
  cursor,
  signal,
}: Signal & { actor: string; action: string; cursor: string | undefined }) =>
  read(zAdminListAuditResponse, admin.options({ signal }).query(query({ actor, action, cursor })).get("/admin/audit"));
