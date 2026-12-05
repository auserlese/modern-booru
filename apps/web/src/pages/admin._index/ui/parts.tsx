import { LuTriangleAlert } from "react-icons/lu";

import type { SettingState } from "~/entities/admin";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { formatAgo } from "~/shared/lib/format";
import { Tip } from "~/shared/ui/components/Tip";
import { Button } from "~/shared/ui/primitives/button";

import { formatSettingValue, type SettingView } from "../model/setting-view";

const SOURCE: Record<SettingState["source"], { label: () => string; className: string }> = {
  database: { label: m.admin_source_database, className: "border-primary/40 text-primary" },
  env: { label: m.admin_source_env, className: "border-tag-meta/45 text-tag-meta" },
  default: { label: m.admin_source_default, className: "border-border-strong text-subtle" },
};

function sourceExplained(setting: SettingView): string {
  switch (setting.source) {
    case "database":
      return setting.env ? m.admin_source_database_env_tip({ env: setting.env }) : m.admin_source_database_tip();
    case "env":
      return m.admin_source_env_tip({ env: setting.env ?? "" });
    default:
      return m.admin_source_default_tip();
  }
}

/** Where the value in force comes from: saved here, seeded by an env variable, or the built-in default. */
export function SourceBadge({ setting }: { setting: SettingView }) {
  const look = SOURCE[setting.source];

  return (
    <Tip label={sourceExplained(setting)}>
      <span
        tabIndex={0}
        className={cn(
          "inline-flex h-5 items-center rounded-md border px-1.5 font-mono text-[10px] tracking-[0.06em] uppercase outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          look.className
        )}
      >
        {look.label()}
      </span>
    </Tip>
  );
}

/** The quiet facts under a setting: its env variable, its default and when it was last changed here. */
export function MetaLine({ setting, className }: { setting: SettingView; className?: string }) {
  const parts = [
    setting.env,
    m.admin_meta_default({ value: formatSettingValue(setting.defaultValue) }),
    setting.updatedAt ? m.admin_meta_changed_when({ when: formatAgo(setting.updatedAt) }) : null,
  ].filter((part) => part !== null);

  return <p className={cn("font-mono text-[11px] leading-relaxed text-subtle", className)}>{parts.join(" · ")}</p>;
}

/** Another admin saved this setting while it was being edited here: what is saved now, what is staged, and a choice. */
export function ConflictNote({
  theirs,
  mine,
  onKeepMine,
  onUseTheirs,
}: {
  theirs: SettingView;
  mine: unknown;
  onKeepMine: () => void;
  onUseTheirs: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning/8 p-3 sm:col-span-2"
    >
      <p className="flex items-start gap-2 text-[13px]">
        <LuTriangleAlert
          aria-hidden
          className="mt-0.5 size-4 shrink-0 text-warning"
        />
        <span>
          {theirs.updatedAt
            ? m.admin_conflict_body_when({ when: formatAgo(theirs.updatedAt) })
            : m.admin_conflict_body_plain()}
        </span>
      </p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 pl-6 text-[13px]">
        <dt className="text-subtle">{m.admin_conflict_theirs()}</dt>
        <dd className="font-medium break-words">{formatSettingValue(theirs.value)}</dd>
        <dt className="text-subtle">{m.admin_conflict_mine()}</dt>
        <dd className="font-medium break-words">{formatSettingValue(mine)}</dd>
      </dl>
      <div className="flex flex-wrap gap-2 pl-6">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onKeepMine}
          className="pointer-coarse:h-11"
        >
          {m.admin_conflict_keep_mine()}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onUseTheirs}
          className="pointer-coarse:h-11"
        >
          {m.admin_conflict_use_theirs()}
        </Button>
      </div>
    </div>
  );
}
