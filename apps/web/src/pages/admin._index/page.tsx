import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import {
  adminKeys,
  adminReason,
  adminRoute,
  describeAdminError,
  SaveBar,
  SectionGate,
  SettingSaveFailed,
  settingsQuery,
  useAdminAbility,
  useSaveSettings,
} from "~/entities/admin";
import { m } from "~/shared/i18n";
import { pageMeta } from "~/shared/lib/page-meta";
import { ErrorState } from "~/shared/ui/components/ErrorState";
import { SettingsSection } from "~/shared/ui/components/SettingsSection";
import { Skeleton } from "~/shared/ui/primitives/skeleton";

import { groupLabel, type SettingView, viewOf } from "./model/setting-view";
import { changesOf, isDirty, type SettingsValues, settingsSchema, valuesOf } from "./model/settings-form";
import { type Conflict, SafeModeLock, SettingRow } from "./ui/SettingRow";

const HEADLINE = "safeMode.locked";

const route = adminRoute("settings", (client) => client.prefetchQuery(settingsQuery));

export const loader = route.loader;
export const clientLoader = route.clientLoader;

export const meta = () => pageMeta(m.admin_nav_settings(), { noindex: true });

function SettingsSkeleton() {
  return (
    <div
      aria-busy
      aria-label={m.admin_loading()}
      className="flex flex-col gap-10"
    >
      <Skeleton className="h-36 w-full rounded-lg" />
      {[{ id: "group", rows: ["a", "b"] }].map((group) => (
        <div
          key={group.id}
          className="flex flex-col gap-3"
        >
          <Skeleton className="h-3 w-24" />
          {group.rows.map((row) => (
            <div
              key={row}
              className="flex items-start justify-between gap-8 border-t py-4"
            >
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-3 w-full max-w-md" />
              </div>
              <Skeleton className="h-9 w-40" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function SettingsEditor({ settings }: { settings: SettingView[] }) {
  const client = useQueryClient();
  const formId = useId();
  const { ability } = useAdminAbility();
  const canWrite = ability.can("write", "settings");
  const save = useSaveSettings();
  const [conflicts, setConflicts] = useState<SettingView["key"][]>([]);
  const [failure, setFailure] = useState<string | null>(null);

  const form = useForm<SettingsValues>({
    resolver: zodResolver(settingsSchema(settings)),
    defaultValues: valuesOf(settings),
    mode: "onChange",
  });
  const drafts = useWatch({ control: form.control, name: "items" });
  const dirtyCount = settings.filter((setting, index) => isDirty(setting, drafts[index])).length;

  const conflictFor = (setting: SettingView, index: number): Conflict | undefined =>
    conflicts.includes(setting.key)
      ? {
          theirs: setting,
          onKeepMine: () => setConflicts((current) => current.filter((key) => key !== setting.key)),
          onUseTheirs: () => {
            setConflicts((current) => current.filter((key) => key !== setting.key));
            form.resetField(`items.${index}`, { defaultValue: { value: setting.value } });
          },
        }
      : undefined;

  const submit = form.handleSubmit(async ({ items }) => {
    setFailure(null);

    try {
      const saved = await save.mutateAsync(changesOf(settings, items));
      form.reset(valuesOf(settings.map((setting) => saved.find((item) => item.key === setting.key) ?? setting).map(viewOf)));
      toast(m.admin_settings_saved());
    } catch (error: unknown) {
      if (error instanceof SettingSaveFailed && adminReason(error.cause) === "version_conflict") {
        await client.refetchQueries({ queryKey: adminKeys.settings });
        setConflicts((current) => [...new Set([...current, error.key])]);

        return;
      }

      setFailure(describeAdminError(error));
    }
  });

  const headlineIndex = settings.findIndex((setting) => setting.key === HEADLINE);
  const headline = settings[headlineIndex];
  const groups = new Map<string, { setting: SettingView; index: number }[]>();

  for (const [index, setting] of settings.entries()) {
    if (setting.key !== HEADLINE) {
      groups.set(setting.group, [...(groups.get(setting.group) ?? []), { setting, index }]);
    }
  }

  return (
    <form
      id={formId}
      noValidate
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-10"
    >
      {canWrite ? null : <p className="-mb-4 text-xs text-muted-foreground">{m.admin_settings_read_only()}</p>}
      {failure ? (
        <p
          role="alert"
          className="-mb-4 rounded-lg border border-destructive/40 bg-destructive/8 px-3 py-2 text-[13px] text-destructive"
        >
          {failure}
        </p>
      ) : null}
      {headline ? (
        <SafeModeLock
          setting={headline}
          index={headlineIndex}
          form={form}
          canWrite={canWrite}
          conflict={conflictFor(headline, headlineIndex)}
          canReadRoles={ability.can("read", "role")}
        />
      ) : null}
      {[...groups].map(([group, rows]) => (
        <SettingsSection
          key={group}
          title={groupLabel(group)}
        >
          {rows.map(({ setting, index }) => (
            <SettingRow
              key={setting.key}
              setting={setting}
              index={index}
              form={form}
              canWrite={canWrite}
              conflict={conflictFor(setting, index)}
            />
          ))}
        </SettingsSection>
      ))}
      <SaveBar
        count={dirtyCount}
        saving={save.isPending}
        blocked={conflicts.length > 0 ? m.admin_conflict_blocked({ count: conflicts.length }) : undefined}
        formId={formId}
        onDiscard={() => {
          form.reset(valuesOf(settings));
          setConflicts([]);
          setFailure(null);
        }}
      />
    </form>
  );
}

function SettingsScreen() {
  const query = useQuery(settingsQuery);

  if (query.isPending) {
    return <SettingsSkeleton />;
  }

  if (query.isError) {
    return (
      <ErrorState
        error={query.error}
        sourceName=""
        onRetry={() => void query.refetch()}
      />
    );
  }

  return <SettingsEditor settings={query.data.map(viewOf)} />;
}

/** The instance settings: the Safe mode lock first, then every group of the registry, saved together from one bar. */
export default function AdminSettingsPage() {
  return (
    <SectionGate
      section="settings"
      skeleton={<SettingsSkeleton />}
    >
      <SettingsScreen />
    </SectionGate>
  );
}
