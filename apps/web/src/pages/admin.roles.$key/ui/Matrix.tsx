import { type PermissionEntry, permissionCatalog } from "@unibooru/schemas";
import { LuBan, LuCheck, LuMinus } from "react-icons/lu";

import type { Conditions, Role } from "~/entities/admin";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { Tip } from "~/shared/ui/components/Tip";
import { Popover, PopoverContent, PopoverTrigger } from "~/shared/ui/primitives/popover";

import { type Cell, cellOf, conditionsOf, matrixOf } from "../model/matrix";

const LOOK: Record<Cell, { className: string; icon: React.ReactNode; label: () => string }> = {
  allow: {
    className: "border-success/45 bg-success/12 text-success",
    icon: <LuCheck size={15} />,
    label: m.admin_effect_allow,
  },
  deny: {
    className: "border-destructive/45 bg-destructive/12 text-destructive",
    icon: <LuBan size={14} />,
    label: m.admin_effect_deny,
  },
  none: {
    className: "border-dashed border-border-strong text-subtle",
    icon: <LuMinus size={14} />,
    label: m.admin_cell_none,
  },
};

function ConditionsBadge({ conditions }: { conditions: Conditions }) {
  return (
    <Popover>
      <PopoverTrigger
        aria-label={m.admin_conditions_open()}
        className="absolute -top-1.5 -right-1.5 z-10 rounded-sm border border-warning/50 bg-card px-1 font-mono text-[9.5px] leading-[14px] text-warning outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:px-1.5 pointer-coarse:leading-5"
      >
        {m.admin_conditions_badge()}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-72 gap-2"
      >
        <p className="text-xs text-muted-foreground">{m.admin_conditions_body()}</p>
        <pre className="overflow-x-auto rounded-md bg-muted p-2 font-mono text-[11.5px] leading-relaxed">
          {JSON.stringify(conditions, null, 2)}
        </pre>
      </PopoverContent>
    </Popover>
  );
}

function MatrixCell({ entry, cell, conditions }: { entry: PermissionEntry; cell: Cell; conditions: Conditions | null }) {
  const look = LOOK[cell];

  return (
    <span className="relative inline-flex md:flex">
      <Tip label={`${entry.key}\n${entry.description}`}>
        <span
          tabIndex={0}
          className={cn(
            "inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-md border px-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11 md:w-full",
            look.className
          )}
        >
          <span aria-hidden>{look.icon}</span>
          <span
            aria-hidden
            className="font-mono text-[11px] md:hidden"
          >
            {entry.action}
          </span>
          <span className="sr-only">{m.admin_cell_read({ permission: entry.key, state: look.label() })}</span>
        </span>
      </Tip>
      {conditions && cell !== "none" ? <ConditionsBadge conditions={conditions} /> : null}
    </span>
  );
}

/**
 * Every catalog entry as resource rows and action columns, each cell what the role says: allow, deny, or nothing.
 * On a phone the columns fold into each row, and every cell names its action.
 */
export function Matrix({ role }: { role: Role }) {
  const { actions, resources } = matrixOf(permissionCatalog);
  const columns = { gridTemplateColumns: `minmax(8rem,10rem) repeat(${actions.length}, minmax(3.25rem,1fr))` };

  return (
    <div
      role="group"
      aria-label={m.admin_matrix_label()}
      className="flex flex-col"
    >
      <div
        aria-hidden
        style={columns}
        className="grid gap-2 border-b pb-2 max-md:hidden"
      >
        <span />
        {actions.map((action) => (
          <span
            key={action}
            className="truncate text-center font-mono text-[10.5px] text-subtle"
            title={action}
          >
            {action}
          </span>
        ))}
      </div>
      {resources.map(([resource, entries]) => (
        <div
          key={resource}
          style={columns}
          className="flex flex-col gap-2 border-b py-2.5 md:grid md:items-center"
        >
          <span className="font-mono text-[12px] text-foreground">{resource}</span>
          <div className="contents max-md:flex max-md:flex-wrap max-md:gap-1.5">
            {entries.map((entry) => (
              <span
                key={entry.key}
                style={{ gridColumnStart: actions.indexOf(entry.action) + 2 }}
                className="max-md:contents"
              >
                <MatrixCell
                  entry={entry}
                  cell={cellOf(role, entry)}
                  conditions={conditionsOf(role, entry)}
                />
              </span>
            ))}
          </div>
        </div>
      ))}
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 pt-3 text-xs text-muted-foreground">
        {(["allow", "deny", "none"] as const).map((cell) => (
          <li
            key={cell}
            className="flex items-center gap-1.5"
          >
            <span
              aria-hidden
              className={cn("inline-flex size-5 items-center justify-center rounded-sm border", LOOK[cell].className)}
            >
              {LOOK[cell].icon}
            </span>
            {LOOK[cell].label()}
          </li>
        ))}
        <li className="text-subtle">{m.admin_matrix_deny_wins()}</li>
      </ul>
    </div>
  );
}
