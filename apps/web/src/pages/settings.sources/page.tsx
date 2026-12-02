import { useQuery } from "@tanstack/react-query";
import { LuEllipsis, LuKeyRound, LuUnplug } from "react-icons/lu";
import { useNavigate } from "react-router";
import { toast } from "sonner";

import { useDisconnectCredential } from "~/entities/credential";
import { historyQuery } from "~/entities/history";
import { SourceMark } from "~/entities/source";
import { m } from "~/shared/i18n";
import { browseHref, historySetupHref } from "~/shared/lib/routes";
import { AppLink } from "~/shared/ui/components/app-link";
import { SettingsSection } from "~/shared/ui/components/SettingsSection";
import { Spinner } from "~/shared/ui/components/Spinner";
import { lastSource } from "~/shared/storage";
import { Button, buttonVariants } from "~/shared/ui/primitives/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/shared/ui/primitives/dropdown-menu";

import { HistoryStatus } from "~/features/history-setup";
import { type SourceRow, useSourceRows } from "~/features/source-keys";
import { pageMeta } from "~/shared/lib/page-meta";
import { routePrefetch } from "~/shared/api";

const untilText = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

/** The line under a Source's name, as the parts that say where it stands. */
function standing({ status }: SourceRow): string[] {
  switch (status.kind) {
    case "connected":
      return [
        status.user,
        status.expiresAt
          ? m.source_key_until({ time: untilText(status.expiresAt) })
          : m.source_key_saved(),
      ];
    case "none":
      return [m.settings_sources_ready()];
    case "server":
      return [m.settings_sources_server()];
    case "required":
      return [m.source_status_required()];
    case "anonymous":
      return [m.settings_sources_anonymous()];
    default:
      return [];
  }
}

function Row({ row, active, onBrowse }: { row: SourceRow; active: boolean; onBrowse: () => void }) {
  const { source, credential } = row;
  const disconnect = useDisconnectCredential();
  const imported = useQuery(historyQuery).data?.items.find(
    (item) => item.source === source.id
  )?.state;

  const forget = () => {
    const hadHistory = imported !== undefined && imported !== "idle";

    disconnect.mutate(source.id, {
      onSuccess: () => {
        if (hadHistory) {
          toast(m.history_forgotten_toast({ source: source.name }));
        }
      },
    });
  };

  return (
    <div className="py-3.5">
      <div className="flex items-center gap-3">
        <SourceMark
          id={source.id}
          name={source.name}
        />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm font-medium">
            {source.name}
            <span className="font-mono text-xs font-normal text-muted-foreground max-sm:hidden">
              {source.host}
            </span>
            {active ? (
              <span className="rounded-full bg-primary/15 px-2 py-px text-[11px] font-normal text-primary">
                {m.settings_sources_active()}
              </span>
            ) : null}
          </p>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span>{standing(row).join(" · ")}</span>
            {credential ? (
              <HistoryStatus
                source={source.id}
                sourceName={source.name}
              />
            ) : null}
          </p>
        </div>
        {credential ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={m.settings_sources_more({ source: source.name })}
                />
              }
            >
              <LuEllipsis />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={onBrowse}>{m.source_browse()}</DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                disabled={disconnect.isPending}
                aria-label={`${m.source_key_remove()}: ${source.name}`}
                onClick={forget}
              >
                <LuUnplug />
                {m.source_key_remove()}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : source.auth === "none" ? null : (
          <AppLink
            to={historySetupHref(source.id)}
            aria-label={`${m.settings_sources_add_key()}: ${source.name}`}
            className={buttonVariants({ size: "sm", variant: "outline" })}
          >
            <LuKeyRound data-icon="inline-start" />
            {m.settings_sources_add_key()}
          </AppLink>
        )}
      </div>
      {disconnect.isError ? (
        <p
          role="alert"
          className="mt-2 text-xs text-destructive"
        >
          {m.source_key_forgotten_error()}
        </p>
      ) : null}
    </div>
  );
}

/** The "Sources and API keys" tab: every Source, signed in or not. Keys are added only through each Source's setup. */
/** Where each Source's history import stands. */
const route = routePrefetch(async (client) => {
  await client.prefetchQuery(historyQuery);
});

export const loader = route.loader;
export const clientLoader = route.clientLoader;

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => pageMeta(m.meta_sources(), { noindex: true });

export default function SourcesSettings() {
  const { rows, isPending } = useSourceRows();
  const navigate = useNavigate();
  const active = lastSource.read();

  if (isPending) {
    return <Spinner label={m.grid_loading()} />;
  }

  const groups = [
    { title: m.settings_sources_signed_in(), rows: rows.filter((row) => row.credential) },
    { title: m.settings_sources_not_signed_in(), rows: rows.filter((row) => !row.credential) },
  ].filter((group) => group.rows.length > 0);

  return (
    <div className="flex flex-col gap-10">
      {groups.map((group) => (
        <SettingsSection
          key={group.title}
          title={group.title}
          count={group.rows.length}
        >
          {group.rows.map((row) => (
            <Row
              key={row.source.id}
              row={row}
              active={row.source.id === active}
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
