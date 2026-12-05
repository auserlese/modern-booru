import { z } from "zod";
import { instanceSettings, type SettingKey, settingValuesSchema } from "@unibooru/schemas";

import type { SettingState } from "~/entities/admin";
import { m } from "~/shared/i18n";

export type SettingKind = { kind: "boolean" } | { kind: "number" } | { kind: "text" } | { kind: "choice"; options: string[] };

/** A setting as the page shows it: its state from the API beside its registry entry (label, group, default, env seed). */
export type SettingView = SettingState & {
  label: string;
  description: string;
  group: string;
  defaultValue: unknown;
  env: string | null;
  control: SettingKind;
};

function controlOf(key: SettingKey): SettingKind {
  const field: z.ZodType = settingValuesSchema.shape[key];

  if (field instanceof z.ZodBoolean) {
    return { kind: "boolean" };
  }

  if (field instanceof z.ZodNumber) {
    return { kind: "number" };
  }

  if (field instanceof z.ZodEnum) {
    return { kind: "choice", options: field.options.map(String) };
  }

  return { kind: "text" };
}

export const viewOf = (state: SettingState): SettingView => {
  const definition = instanceSettings[state.key];

  return {
    ...state,
    label: definition.label,
    description: definition.description,
    group: definition.group,
    defaultValue: definition.default,
    env: definition.env,
    control: controlOf(state.key),
  };
};

/** Whether a value fits the setting's own schema, the one the API parses it with. */
export const fits = (key: SettingKey, value: unknown): boolean => settingValuesSchema.shape[key].safeParse(value).success;

const GROUPS: Record<string, () => string> = { content: m.admin_group_content };

export const groupLabel = (group: string): string => GROUPS[group]?.() ?? group;

/** A value as the row prints it in prose: "On", "Off", the text, or "empty". */
export function formatSettingValue(value: unknown): string {
  if (typeof value === "boolean") {
    return value ? m.admin_value_on() : m.admin_value_off();
  }

  if (value === null || value === undefined || value === "") {
    return m.admin_value_empty();
  }

  return typeof value === "string" || typeof value === "number" ? String(value) : JSON.stringify(value);
}
