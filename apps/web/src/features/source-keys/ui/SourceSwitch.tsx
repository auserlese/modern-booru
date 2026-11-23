import { useNavigate } from "react-router";

import { describeStatus, SourceMark } from "@/entities/source";
import type { SourceId } from "@/shared/api";
import { m } from "@/shared/i18n";
import { browseHref } from "@/shared/lib/routes";
import { lastSource } from "@/shared/storage";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@/shared/ui/primitives/menu";

import { useSourceRows } from "../model/use-source-statuses";

/** The top bar's "Browse from" menu: every Source with where it stands, and the way to manage keys. */
export function SourceSwitch({
  current,
  onManage,
}: {
  current: SourceId;
  onManage: () => void;
}) {
  const { rows } = useSourceRows();
  const navigate = useNavigate();
  const here = rows.find((row) => row.source.id === current);

  const choose = (id: SourceId) => {
    lastSource.write(id);
    void navigate(browseHref({ source: id }));
  };

  return (
    <Menu>
      <MenuTrigger
        aria-label={`${m.source_switch_label()}: ${here?.source.name ?? current}`}
        className="inline-flex h-8 items-center gap-2 rounded-lg border px-2.5 font-mono text-xs text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <SourceMark
          id={current}
          name={here?.source.name ?? current}
        />
        <span>{here?.source.name ?? current}</span>
        <span aria-hidden>{"▾"}</span>
      </MenuTrigger>
      <MenuContent
        align="start"
        className="min-w-72"
      >
        <p className="px-2.5 py-1.5 text-xs text-muted-foreground">{m.source_switch_label()}</p>
        {rows.map(({ source, status }) => (
          <MenuItem
            key={source.id}
            aria-current={source.id === current ? "true" : undefined}
            onClick={() => {
              choose(source.id);
            }}
            className="gap-3"
          >
            <SourceMark
              id={source.id}
              name={source.name}
            />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-medium">{source.name}</span>
              <span className="text-xs text-muted-foreground">{describeStatus(status)}</span>
            </span>
            {source.id === current ? <span aria-hidden>{"✓"}</span> : null}
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem onClick={onManage}>{m.source_switch_manage()}</MenuItem>
      </MenuContent>
    </Menu>
  );
}
