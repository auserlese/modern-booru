import { useId, useState } from "react";
import { LuChevronDown, LuShieldAlert } from "react-icons/lu";

import { type AuditEntry, useUsernames } from "~/entities/admin";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { formatDate } from "~/shared/lib/format";

import { actionLabel } from "../model/actions";
import { type DiffRow, diffOf, display } from "../model/diff";

const MARK: Record<DiffRow["change"], { sign: string; className: string; label: () => string }> = {
  added: { sign: "+", className: "bg-success/10 text-success", label: m.admin_audit_change_added },
  removed: { sign: "−", className: "bg-destructive/10 text-destructive", label: m.admin_audit_change_removed },
  changed: { sign: "~", className: "bg-warning/10 text-warning", label: m.admin_audit_change_changed },
  same: { sign: " ", className: "text-subtle", label: m.admin_audit_change_same },
};

function DiffValue({ row }: { row: DiffRow }) {
  switch (row.change) {
    case "added":
      return <span>{display(row.after)}</span>;
    case "removed":
      return <span className="line-through decoration-destructive/60">{display(row.before)}</span>;
    case "changed":
      return (
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-subtle line-through">{display(row.before)}</span>
          <span aria-hidden>→</span>
          <span className="sr-only">{m.admin_audit_became()}</span>
          <span>{display(row.after)}</span>
        </span>
      );
    default:
      return <span>{display(row.value)}</span>;
  }
}

/** Before and after as a list of changed fields; unchanged ones stay folded until asked for. */
function DiffView({ entry }: { entry: AuditEntry }) {
  const [unchanged, setUnchanged] = useState(false);
  const rows = diffOf(entry.before, entry.after);
  const changed = rows.filter((row) => row.change !== "same");
  const shown = unchanged ? rows : changed;
  const hidden = rows.length - changed.length;

  if (rows.length === 0) {
    return <p className="text-xs text-subtle">{m.admin_audit_no_change()}</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      <ul
        aria-label={m.admin_audit_diff()}
        className="overflow-hidden rounded-md border font-mono text-[12px]"
      >
        {shown.map((row) => (
          <li
            key={`${row.change}:${row.path}:${display(row.change === "same" ? row.value : row.change === "removed" ? row.before : row.after)}`}
            className={cn("grid grid-cols-[1.25rem_minmax(6rem,10rem)_minmax(0,1fr)] gap-2 border-b px-2 py-1.5 last:border-b-0", MARK[row.change].className)}
          >
            <span aria-hidden>{MARK[row.change].sign}</span>
            <span className="truncate text-subtle">{row.path || "·"}</span>
            <span className="min-w-0 break-words text-foreground">
              <span className="sr-only">{MARK[row.change].label()} </span>
              <DiffValue row={row} />
            </span>
          </li>
        ))}
      </ul>
      {hidden > 0 ? (
        <button
          type="button"
          onClick={() => setUnchanged((value) => !value)}
          aria-pressed={unchanged}
          className="self-start rounded-md text-xs text-subtle underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:py-2"
        >
          {unchanged ? m.admin_audit_hide_unchanged() : m.admin_audit_show_unchanged({ count: hidden })}
        </button>
      ) : null}
    </div>
  );
}

function AuditRow({ entry, onActor }: { entry: AuditEntry; onActor: (id: string, name: string) => void }) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const denied = entry.action === "access.denied";
  const actor = entry.actorUsername ?? m.admin_audit_system();
  const target = useUsernames()(entry.target);

  return (
    <li className="border-b">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailsId}
        onClick={() => setOpen((value) => !value)}
        className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3 text-left text-sm outline-none hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50 md:grid-cols-[9.5rem_8rem_minmax(0,14rem)_minmax(0,1fr)_auto] md:px-2"
      >
        <time
          dateTime={entry.at}
          className="font-mono text-[11.5px] text-subtle tabular-nums max-md:col-span-2"
        >
          {formatDate(entry.at)}
        </time>
        <span className={cn("truncate font-medium max-md:hidden", entry.actorId ? "ph-no-capture" : "text-subtle")}>{actor}</span>
        <span className="flex min-w-0 items-center gap-2">
          {denied ? (
            <LuShieldAlert
              aria-hidden
              className="size-4 shrink-0 text-destructive"
            />
          ) : null}
          <span className={cn("truncate", denied && "text-destructive")}>
            <span className={cn("md:hidden", entry.actorId && "ph-no-capture")}>{actor} · </span>
            {actionLabel(entry.action)}
          </span>
        </span>
        <span
          className={cn(
            "min-w-0 truncate text-muted-foreground max-md:col-span-1 max-md:row-start-3",
            target === null ? "font-mono text-[11.5px] text-subtle" : "ph-no-capture"
          )}
        >
          {target ?? entry.target ?? "—"}
        </span>
        <LuChevronDown
          aria-hidden
          className={cn("size-4 text-subtle transition-transform duration-200 max-md:row-start-2", open && "rotate-180")}
        />
      </button>
      <div
        id={detailsId}
        hidden={!open}
        className="flex flex-col gap-3 pb-4 md:px-2"
      >
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[13px]">
          <dt className="text-subtle">{m.admin_audit_action()}</dt>
          <dd className="font-mono text-[12px]">{entry.action}</dd>
          {entry.reason ? (
            <>
              <dt className="text-subtle">{m.admin_audit_reason()}</dt>
              <dd className="text-pretty">{entry.reason}</dd>
            </>
          ) : null}
          {entry.actorId ? (
            <>
              <dt className="text-subtle">{m.admin_audit_actor()}</dt>
              <dd>
                <button
                  type="button"
                  onClick={() => onActor(entry.actorId ?? "", actor)}
                  className="ph-no-capture rounded-sm text-left underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:py-2"
                >
                  {m.admin_audit_only_actor({ name: actor })}
                </button>
              </dd>
            </>
          ) : null}
          {entry.requestId ? (
            <>
              <dt className="text-subtle">{m.admin_audit_request()}</dt>
              <dd className="font-mono text-[12px] select-all">{entry.requestId}</dd>
            </>
          ) : null}
        </dl>
        {open ? <DiffView entry={entry} /> : null}
      </div>
    </li>
  );
}

/** The audit entries, newest first; each opens to its reason, request id and what it changed. */
export function AuditList({
  entries,
  onActor,
}: {
  entries: AuditEntry[];
  onActor: (id: string, name: string) => void;
}) {
  return (
    <ul className="border-t">
      {entries.map((entry) => (
        <AuditRow
          key={entry.id}
          entry={entry}
          onActor={onActor}
        />
      ))}
    </ul>
  );
}
