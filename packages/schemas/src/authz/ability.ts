import { createMongoAbility, type ForcedSubject, type MongoAbility } from "@casl/ability";
import { z } from "zod";

import {
  type PermissionAction,
  permissionActionSchema,
  type PermissionResource,
  permissionResourceSchema,
} from "./catalog";

/**
 * One compiled rule, the shape CASL reads. The API compiles an Account's roles and grants into these and sends them
 * with `/me`, so the web app builds the very ability the server enforces: denies come after allows, so a deny wins.
 */
export const authzRuleSchema = z.object({
  action: permissionActionSchema,
  subject: permissionResourceSchema,
  inverted: z.boolean().optional(),
  conditions: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});
export type AuthzRule = z.infer<typeof authzRuleSchema>;

/** What the viewer may do. `version` changes whenever any role or grant changes, for anyone. */
export const permissionsSchema = z.object({
  version: z.number().int().nonnegative(),
  rules: z.array(authzRuleSchema),
});
export type Permissions = z.infer<typeof permissionsSchema>;

export type AppAbility = MongoAbility<
  [PermissionAction, PermissionResource | (ForcedSubject<PermissionResource> & Record<string, unknown>)]
>;

export const abilityFromRules = (rules: readonly AuthzRule[]): AppAbility => createMongoAbility<AppAbility>([...rules]);
