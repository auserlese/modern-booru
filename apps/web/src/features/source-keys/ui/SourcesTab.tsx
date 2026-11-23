import { useState } from "react";
import { useNavigate } from "react-router";

import { useDisconnectCredential } from "@/entities/credential";
import { describeStatus, SourceMark } from "@/entities/source";
import type { SourceId } from "@/shared/api";
import { m } from "@/shared/i18n";
import { browseHref } from "@/shared/lib/routes";
import { lastSource } from "@/shared/storage";
import { Spinner } from "@/shared/ui/components/Spinner";
import { Button } from "@/shared/ui/primitives/button";

import { type SourceRow, useSourceRows } from "../model/use-source-statuses";
import { KeyForm } from "./KeyForm";

const untilText = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

function Row({
  row,
  editing,
  onEdit,
  onStop,
  onBrowse,
}: {
  row: SourceRow;
  editing: boolean;
  onEdit: () => void;
  onStop: () => void;
  onBrowse: () => void;
}) {
  const { source, status, credential } = row;
  const disconnect = useDisconnectCredential();

  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <SourceMark
          id={source.id}
          name={source.name}
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {source.name} <span className="font-mono text-xs text-muted-foreground">{source.host}</span>
          </p>
          <p className="text-xs text-muted-foreground">
            {describeStatus(status)}
            {status.kind === "connected"
              ? ` · ${status.expiresAt ? m.source_key_until({ time: untilText(status.expiresAt) }) : m.source_key_saved()}`
              : ""}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          {source.auth === "none" ? null : (
            <Button
              size="sm"
              variant="outline"
              aria-label={`${credential ? m.source_key_edit() : m.source_key_add()}: ${source.name}`}
              aria-expanded={editing}
              onClick={editing ? onStop : onEdit}
            >
              {credential ? m.source_key_edit() : m.source_key_add()}
            </Button>
          )}
          {credential ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={disconnect.isPending}
              aria-label={`${m.source_key_remove()}: ${source.name}`}
              onClick={() => {
                disconnect.mutate(source.id);
              }}
            >
              {m.source_key_remove()}
            </Button>
          ) : null}
          <Button
            size="sm"
            aria-label={`${m.source_browse()}: ${source.name}`}
            onClick={onBrowse}
          >
            {m.source_browse()}
          </Button>
        </div>
      </div>
      {disconnect.isError ? (
        <p
          role="alert"
          className="mt-2 text-xs text-destructive"
        >
          {m.source_key_forgotten_error()}
        </p>
      ) : null}
      {editing ? (
        <KeyForm
          source={source}
          existing={credential}
          onDone={onStop}
          onCancel={onStop}
        />
      ) : null}
    </li>
  );
}

/** The "Sources and API keys" tab: every Source, where it stands, and the form to give it a key for this session or for the Account. */
export function SourcesTab({
  initialEditing,
  onBrowsed,
}: {
  initialEditing?: SourceId | undefined;
  onBrowsed: () => void;
}) {
  const { rows, isPending } = useSourceRows();
  const [editing, setEditing] = useState<SourceId | undefined>(initialEditing);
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
          editing={editing === row.source.id}
          onEdit={() => {
            setEditing(row.source.id);
          }}
          onStop={() => {
            setEditing(undefined);
          }}
          onBrowse={() => {
            lastSource.write(row.source.id);
            void navigate(browseHref({ source: row.source.id }));
            onBrowsed();
          }}
        />
      ))}
    </ul>
  );
}
