import { useQuery } from "@tanstack/react-query";
import { LuArrowUpRight, LuKeyRound, LuUnplug } from "react-icons/lu";
import { useNavigate } from "react-router";
import { toast } from "sonner";

import { useDisconnectCredential } from "~/entities/credential";
import { historyQuery } from "~/entities/history";
import { describeStatus, SourceMark } from "~/entities/source";
import { m } from "~/shared/i18n";
import { browseHref, historySetupHref } from "~/shared/lib/routes";
import { AppLink } from "~/shared/ui/components/app-link";
import { lastSource } from "~/shared/storage";
import { Spinner } from "~/shared/ui/components/Spinner";
import { Button, buttonVariants } from "~/shared/ui/primitives/button";

import { HistoryStatus } from "~/features/history-setup";
import { type SourceRow, useSourceRows } from "~/features/source-keys";

const untilText = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

function Row({ row, onBrowse }: { row: SourceRow; onBrowse: () => void }) {
  const { source, status, credential } = row;
  const disconnect = useDisconnectCredential();
  const connected = credential !== undefined;
  const imported = useQuery(historyQuery).data?.items.find(
    (item) => item.source === source.id
  )?.state;

  return (
    <li className="py-3.5">
      <div className="flex items-center gap-3">
        <SourceMark
          id={source.id}
          name={source.name}
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {source.name}{" "}
            <span className="font-mono text-xs text-muted-foreground max-sm:hidden">
              {source.host}
            </span>
          </p>
          <p className="text-xs text-muted-foreground">
            {describeStatus(status)}
            {status.kind === "connected"
              ? ` · ${status.expiresAt ? m.source_key_until({ time: untilText(status.expiresAt) }) : m.source_key_saved()}`
              : ""}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {source.auth === "none" ? null : connected ? (
            <Button
              size="sm"
              variant="ghost"
              className="text-muted-foreground hover:text-destructive"
              disabled={disconnect.isPending}
              aria-label={`${m.source_key_remove()}: ${source.name}`}
              onClick={() => {
                const hadHistory = imported !== undefined && imported !== "idle";

                disconnect.mutate(source.id, {
                  onSuccess: () => {
                    if (hadHistory) {
                      toast(m.history_forgotten_toast({ source: source.name }));
                    }
                  },
                });
              }}
            >
              <LuUnplug data-icon="inline-start" />
              {m.source_key_remove()}
            </Button>
          ) : (
            <AppLink
              to={historySetupHref(source.id)}
              aria-label={`${m.history_status_set_up()}: ${source.name}`}
              className={buttonVariants({ size: "sm", variant: "outline" })}
            >
              <LuKeyRound data-icon="inline-start" />
              {m.history_status_set_up()}
            </AppLink>
          )}
          <Button
            size="sm"
            variant="ghost"
            aria-label={`${m.source_browse()}: ${source.name}`}
            onClick={onBrowse}
          >
            <span className="max-sm:sr-only">{m.source_browse()}</span>
            <LuArrowUpRight data-icon="inline-end" />
          </Button>
        </div>
      </div>
      {connected ? (
        <HistoryStatus
          source={source.id}
          sourceName={source.name}
        />
      ) : null}
      {disconnect.isError ? (
        <p
          role="alert"
          className="mt-2 text-xs text-destructive"
        >
          {m.source_key_forgotten_error()}
        </p>
      ) : null}
    </li>
  );
}

/** The "Sources and API keys" tab: every Source and where it stands. Keys are added only through each Source's setup. */
export default function SourcesSettings() {
  const { rows, isPending } = useSourceRows();
  const navigate = useNavigate();

  if (isPending) {
    return <Spinner label={m.grid_loading()} />;
  }

  return (
    <ul className="divide-y">
      {rows.map((row) => (
        <Row
          key={row.source.id}
          row={row}
          onBrowse={() => {
            lastSource.write(row.source.id);
            void navigate(browseHref({ source: row.source.id }));
          }}
        />
      ))}
    </ul>
  );
}
