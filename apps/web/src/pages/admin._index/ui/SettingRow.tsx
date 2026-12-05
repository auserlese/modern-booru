import { useId } from "react";
import { type UseFormReturn, useFormState, useWatch } from "react-hook-form";
import { LuLock, LuLockOpen } from "react-icons/lu";

import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { AppLink } from "~/shared/ui/components/app-link";

import type { SettingView } from "../model/setting-view";
import { type Draft, isDirty, type SettingsValues } from "../model/settings-form";
import { ConflictNote, MetaLine, SourceBadge } from "./parts";
import { SettingControl } from "./SettingControl";

export type Conflict = { theirs: SettingView; onKeepMine: () => void; onUseTheirs: () => void };

type RowProps = {
  setting: SettingView;
  index: number;
  form: UseFormReturn<SettingsValues>;
  canWrite: boolean;
  conflict: Conflict | undefined;
};

/** The state one row reads from the form: its draft, whether it differs from what is saved, and its error. */
function useRow({ setting, index, form }: RowProps) {
  const draft: Draft | undefined = useWatch({ control: form.control, name: `items.${index}` });
  const state = useFormState({ control: form.control, name: `items.${index}.value` });
  const error = form.getFieldState(`items.${index}.value`, state).error?.message;

  return {
    draft,
    dirty: isDirty(setting, draft),
    error,
    ids: { label: useId(), help: useId(), input: useId(), error: useId() },
  };
}

const UnsavedDot = () => (
  <span className="inline-flex items-center">
    <span
      aria-hidden
      className="size-1.5 rounded-full bg-primary"
    />
    <span className="sr-only">{m.admin_unsaved()}</span>
  </span>
);

function ConflictFor({ conflict, draft }: { conflict: Conflict | undefined; draft: Draft | undefined }) {
  return conflict ? (
    <ConflictNote
      theirs={conflict.theirs}
      mine={draft?.value}
      onKeepMine={conflict.onKeepMine}
      onUseTheirs={conflict.onUseTheirs}
    />
  ) : null;
}

/** One instance setting: what it does, where its value comes from, and its control. */
export function SettingRow(props: RowProps) {
  const { setting, index, form, canWrite, conflict } = props;
  const row = useRow(props);

  return (
    <div className="grid gap-x-8 gap-y-3 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          {row.dirty ? <UnsavedDot /> : null}
          <label
            id={row.ids.label}
            htmlFor={row.ids.input}
            className="text-sm font-medium"
          >
            {setting.label}
          </label>
          <SourceBadge setting={setting} />
        </div>
        <p
          id={row.ids.help}
          className="max-w-prose text-xs text-pretty text-muted-foreground"
        >
          {setting.description}
        </p>
        <MetaLine setting={setting} />
      </div>
      <div className="flex flex-col items-start gap-1.5 sm:items-end">
        <SettingControl
          setting={setting}
          index={index}
          form={form}
          inputId={row.ids.input}
          labelId={row.ids.label}
          describedBy={row.error ? row.ids.error : row.ids.help}
          invalid={row.error !== undefined}
          disabled={!canWrite}
        />
        {row.error ? (
          <p
            id={row.ids.error}
            className="text-xs text-destructive"
          >
            {row.error}
          </p>
        ) : null}
      </div>
      <ConflictFor
        conflict={conflict}
        draft={row.draft}
      />
    </div>
  );
}

/**
 * The Safe mode lock, first and larger than the rest: the one setting that changes what every visitor sees. It says
 * in words what the current position means and points at the permission that lets an Account past it.
 */
export function SafeModeLock(props: RowProps & { canReadRoles: boolean }) {
  const { setting, index, form, canWrite, conflict, canReadRoles } = props;
  const row = useRow(props);
  const locked = row.draft?.value === true;

  return (
    <section
      aria-labelledby={row.ids.label}
      className={cn(
        "flex flex-col gap-4 rounded-lg border bg-card p-5 transition-colors duration-200 max-sm:p-4",
        locked ? "border-primary/35" : "border-border-strong",
        row.dirty && "ring-1 ring-primary/30"
      )}
    >
      <div className="flex items-start gap-4">
        <span
          aria-hidden
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-full transition-colors duration-200",
            locked ? "bg-primary/14 text-primary" : "bg-muted text-muted-foreground"
          )}
        >
          {locked ? <LuLock size={18} /> : <LuLockOpen size={18} />}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">
            {row.dirty ? <UnsavedDot /> : null}
            <label
              id={row.ids.label}
              htmlFor={row.ids.input}
            >
              {m.admin_setting_safe_locked()}
            </label>
            <SourceBadge setting={setting} />
          </h2>
          <p
            id={row.ids.help}
            className="max-w-prose text-sm text-pretty text-muted-foreground"
          >
            <span className="font-medium text-foreground">
              {locked ? m.admin_safe_lock_on() : m.admin_safe_lock_off()}
            </span>{" "}
            {locked ? m.admin_safe_lock_on_body() : m.admin_safe_lock_off_body()}
          </p>
        </div>
        <div className="pt-1">
          <SettingControl
            setting={setting}
            index={index}
            form={form}
            inputId={row.ids.input}
            labelId={row.ids.label}
            describedBy={row.ids.help}
            invalid={false}
            disabled={!canWrite}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-3 sm:pl-14">
        <MetaLine setting={setting} />
        {canReadRoles ? (
          <AppLink
            to="/admin/roles"
            className="rounded-md text-xs text-subtle underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:py-3"
          >
            {m.admin_safe_lock_who()}
          </AppLink>
        ) : null}
      </div>
      <ConflictFor
        conflict={conflict}
        draft={row.draft}
      />
    </section>
  );
}
