import { z } from "zod";

import type { SettingChange } from "~/entities/admin";
import { m } from "~/shared/i18n";

import { fits, type SettingView } from "./setting-view";

/** One row of the form, by position in the settings list: the edited value. */
export type Draft = { value: unknown };

export type SettingsValues = { items: Draft[] };

export const valuesOf = (settings: readonly SettingView[]): SettingsValues => ({
  items: settings.map((setting) => ({ value: setting.value })),
});

export const isDirty = (setting: SettingView, draft: Draft | undefined): boolean =>
  draft !== undefined && JSON.stringify(draft.value) !== JSON.stringify(setting.value);

export const changesOf = (settings: readonly SettingView[], drafts: readonly Draft[]): SettingChange[] =>
  settings.flatMap((setting, index) => {
    const draft = drafts[index];

    return draft && isDirty(setting, draft) ? [{ key: setting.key, version: setting.version, value: draft.value }] : [];
  });

/** The schema of the whole form: each row must fit its setting's schema in the shared registry. */
export const settingsSchema = (settings: readonly SettingView[]) =>
  z.object({
    items: z.array(z.object({ value: z.unknown() })).superRefine((drafts, context) => {
      for (const [index, draft] of drafts.entries()) {
        const setting = settings[index];

        if (setting && !fits(setting.key, draft.value)) {
          context.addIssue({ code: "custom", path: [index, "value"], message: m.admin_error_invalid() });
        }
      }
    }),
  });
