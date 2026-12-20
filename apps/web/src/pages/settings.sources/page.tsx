import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { LuEllipsis, LuKeyRound, LuUnplug } from "react-icons/lu";
import { useNavigate } from "react-router";
import { toast } from "sonner";

import { useDisconnectCredential } from "~/entities/credential";
import { historyQuery } from "~/entities/history";
import { SourceMark } from "~/entities/source";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { browseHref, historySetupHref } from "~/shared/lib/routes";
import { AppLink } from "~/shared/ui/components/app-link";
import { ErrorState } from "~/shared/ui/components/ErrorState";
import { SettingsSection } from "~/shared/ui/components/SettingsSection";
import { Spinner } from "~/shared/ui/components/Spinner";
import { lastSource } from "~/shared/storage";
import { Button, buttonVariants } from "~/shared/ui/primitives/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "~/shared/ui/primitives/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/shared/ui/primitives/dropdown-menu";

import { HistoryStatus } from "~/features/history-setup";
import { KeyAbilities, type SourceRow, useSourceRows } from "~/features/source-keys";
import { pageMeta } from "~/shared/lib/page-meta";
import { routePrefetch } from "~/shared/api";

/** The time a saved key lapses; the day too when it is not today, so "14:30" never means tomorrow's. */
const untilText = (iso: string) => {
  const at = new Date(iso);
  const sameDay = at.toDateString() === new Date().toDateString();

  return at.toLocaleString(
    undefined,
    sameDay
      ? { hour: "2-digit", minute: "2-digit" }
      : { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }
  );
};

type Tone = "ok" | "warn" | "idle";

/** The line under a Source's name: a tone for the dot and the parts that say where it stands. */
function standing({ status }: SourceRow): { tone: Tone; parts: string[] } {
  switch (status.kind) {
    case "connected":
      return {
        tone: "ok",
        parts: status.expiresAt
          ? [status.user, m.settings_sources_until({ time: untilText(status.expiresAt) })]
          : [status.user],
      };
    case "none":
      return { tone: "ok", parts: [m.settings_sources_ready()] };
    case "server":
      return { tone: "ok", parts: [m.settings_sources_server()] };
    case "required":
      return { tone: "warn", parts: [m.source_status_required()] };
    case "anonymous":
      return { tone: "idle", parts: [m.settings_sources_anonymous()] };
    default:
      return { tone: "idle", parts: [] };
  }
}

const DOT: Record<Tone, string> = { ok: "bg-success", warn: "bg-warning", idle: "bg-subtle" };

function SourceListRow({ row, onBrowse }: { row: SourceRow; onBrowse: () => void }) {
  const { source, credential } = row;
  const disconnect = useDisconnectCredential();
  const imported = useQuery(historyQuery).data?.items.find(
    (item) => item.source === source.id
  )?.state;

  const state = standing(row);
  const [confirming, setConfirming] = useState(false);
  const hadHistory = imported !== undefined && imported !== "idle";

  const forget = () => {
    disconnect.mutate(source.id, {
      onSuccess: () => {
        setConfirming(false);

        if (hadHistory) {
          toast(m.history_forgotten_toast({ source: source.name }));
        }
      },
    });
  };

  return (
    <div className="py-3.5">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 sm:grid-cols-[auto_minmax(0,1fr)_5rem_8.5rem]">
        <SourceMark
          id={source.id}
          name={source.name}
        />
        <div className="min-w-0">
          <p className="flex min-w-0 items-baseline gap-2 text-sm font-medium">
            <span className="shrink-0">{source.name}</span>
            <span className="min-w-0 truncate font-mono text-xs font-normal text-muted-foreground">
              {source.host}
            </span>
          </p>
          <p className="mt-0.5 flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            <span
              aria-hidden
              className={`size-1.5 shrink-0 rounded-full ${DOT[state.tone]}`}
            />
            <span className={cn("truncate", row.status.kind === "connected" && "ph-no-capture")}>
              {state.parts.join(" · ")}
            </span>
          </p>
        </div>
        <div className="col-start-2 row-start-2 -ml-1.5 sm:col-start-3 sm:row-start-1 sm:ml-0">
          <KeyAbilities source={source} />
        </div>
        <div className="col-start-3 row-start-1 flex items-center justify-end gap-1 sm:col-start-4">
          {credential ? (
            <>
              <Button
                size="sm"
                variant="outline"
                className="pointer-coarse:h-11 pointer-coarse:px-3"
                onClick={onBrowse}
                aria-label={`${m.source_browse()} ${source.name}`}
              >
                {m.source_browse()}
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="pointer-coarse:size-11"
                      aria-label={m.settings_sources_more({ source: source.name })}
                    />
                  }
                >
                  <LuEllipsis />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    variant="destructive"
                    disabled={disconnect.isPending}
                    aria-label={`${m.source_key_remove()}: ${source.name}`}
                    onClick={() => {
                      disconnect.reset();
                      setConfirming(true);
                    }}
                  >
                    <LuUnplug />
                    {m.source_key_remove()}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <AppLink
              to={historySetupHref(source.id)}
              aria-label={`${m.settings_sources_add_key()}: ${source.name}`}
              className={`${buttonVariants({ size: "sm", variant: "outline" })} pointer-coarse:h-11 pointer-coarse:px-3`}
            >
              <LuKeyRound data-icon="inline-start" />
              {m.settings_sources_add_key()}
            </AppLink>
          )}
        </div>
        {credential ? (
          <div className="col-span-full">
            <HistoryStatus
              source={source.id}
              sourceName={source.name}
            />
          </div>
        ) : null}
      </div>
      <Dialog
        open={confirming}
        onOpenChange={(open) => {
          if (!disconnect.isPending) {
            setConfirming(open);
          }
        }}
      >
        <DialogContent className="flex flex-col gap-4 p-5">
          <div className="flex flex-col gap-1.5">
            <DialogTitle className="text-base font-medium">
              {m.source_key_forget_title({ source: source.name })}
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              <span>{m.source_key_forget_body({ source: source.name })}</span>
              {hadHistory ? (
                <span>{` ${m.source_key_forget_history({ source: source.name })}`}</span>
              ) : null}
            </DialogDescription>
          </div>
          {disconnect.isError ? (
            <p
              role="alert"
              className="text-xs text-destructive"
            >
              {m.source_key_forgotten_error()}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              disabled={disconnect.isPending}
              onClick={() => {
                setConfirming(false);
              }}
            >
              {m.settings_cancel()}
            </Button>
            <Button
              variant="destructive"
              disabled={disconnect.isPending}
              onClick={forget}
            >
              {m.source_key_forget_action()}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Where each Source's history import stands. */
const route = routePrefetch(async (client) => {
  await client.prefetchQuery(historyQuery);
});

export const loader = route.loader;
export const clientLoader = route.clientLoader;

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => pageMeta(m.meta_sources(), { noindex: true });

/** The "Sources and API keys" tab: every Source, with a key or without. Keys are added only through each Source's setup. */
export default function SourcesSettings() {
  const { rows, isPending, isError, error, refetch } = useSourceRows();
  const navigate = useNavigate();

  if (isPending) {
    return <Spinner label={m.grid_loading()} />;
  }

  if (isError && rows.length === 0) {
    return (
      <ErrorState
        error={error}
        sourceName=""
        onRetry={refetch}
      />
    );
  }

  const groups = [
    { title: m.settings_sources_signed_in(), rows: rows.filter((row) => row.credential) },
    { title: m.settings_sources_not_signed_in(), rows: rows.filter((row) => !row.credential) },
  ].filter((group) => group.rows.length > 0);

  return (
    <div className="flex flex-col gap-10">
      <p className="max-w-prose text-sm text-muted-foreground">{m.settings_sources_privacy()}</p>
      {groups.map((group) => (
        <SettingsSection
          key={group.title}
          title={group.title}
          count={group.rows.length}
        >
          {group.rows.map((row) => (
            <SourceListRow
              key={row.source.id}
              row={row}
              onBrowse={() => {
                lastSource.write(row.source.id);
                void navigate(browseHref({ source: row.source.id }));
              }}
            />
          ))}
        </SettingsSection>
      ))}
    </div>
  );
}
