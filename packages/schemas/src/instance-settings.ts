import { z } from "zod";

import type { PermissionKey } from "./authz/catalog";

export const settingGroupSchema = z.enum(["content"]);
export type SettingGroup = z.infer<typeof settingGroupSchema>;

/** The type of every instance setting. A value read from the database is parsed with its field here. */
export const settingValuesSchema = z.object({
  "safeMode.locked": z.boolean(),
});
export type SettingValues = z.infer<typeof settingValuesSchema>;
export type SettingKey = keyof SettingValues;
export const settingKeySchema = settingValuesSchema.keyof();
export const settingKeys = settingKeySchema.options;

type SettingDefinition<V> = {
  default: V;
  /** The environment variable that seeds it when no admin has changed it. */
  env: string | null;
  group: SettingGroup;
  /** Changing it needs a freshly signed-in session (step-up). */
  sensitive: boolean;
  /** Needed to change it, on top of `settings:write`. */
  permission: PermissionKey;
  label: string;
  description: string;
};

/**
 * Runtime knobs an admin changes without a redeploy. Each resolves to the database value, else its environment
 * seed, else the default here.
 */
export const instanceSettings: { [K in SettingKey]: SettingDefinition<SettingValues[K]> } = {
  "safeMode.locked": {
    default: true,
    env: null,
    group: "content",
    sensitive: false,
    permission: "settings:write",
    label: "Lock Safe mode",
    description: "Everyone browses in Safe mode, except Accounts allowed content:view-unrestricted.",
  },
};

export const settingSourceSchema = z.enum(["database", "env", "default"]);
export type SettingSource = z.infer<typeof settingSourceSchema>;

export const settingStateSchema = z.object({
  key: settingKeySchema,
  value: z.unknown(),
  source: settingSourceSchema,
  /** Send it back with a change; 0 while no admin has changed the setting. */
  version: z.number().int().nonnegative(),
  updatedAt: z.iso.datetime().nullable(),
  updatedBy: z.string().nullable(),
});
export type SettingState = z.infer<typeof settingStateSchema>;

export const settingListSchema = z.object({ items: z.array(settingStateSchema) });

/** `version` is the one last read; a change made since then answers 409 `conflict` instead of overwriting it. */
export const putSettingSchema = z.object({
  value: z.unknown(),
  version: z.number().int().nonnegative(),
  reason: z.string().trim().min(1).max(500).optional(),
});
export type PutSetting = z.infer<typeof putSettingSchema>;
