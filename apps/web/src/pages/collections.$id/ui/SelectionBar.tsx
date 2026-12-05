import { useState } from "react";
import { LuCopy, LuFolderInput, LuTrash2, LuX } from "react-icons/lu";

import { CollectionTargets } from "~/entities/collection";
import type { Collection } from "~/shared/api";
import { m } from "~/shared/i18n";
import { formatCount } from "~/shared/lib/format";
import { Button } from "~/shared/ui/primitives/button";
import { Popover, PopoverContent, PopoverTrigger } from "~/shared/ui/primitives/popover";

export type BatchTarget = { id: string } | { name: string };

/**
 * The bar that rides the bottom of the screen in select mode: how many are picked, and what to do with them. Copy and
 * Move open the list of other Collections right above the button, so choosing a place is one click after the verb.
 */
export function SelectionBar({
  count,
  loaded,
  targets,
  busy,
  onSelectAll,
  onClear,
  onDone,
  onCopy,
  onMove,
  onRemove,
}: {
  count: number;
  loaded: number;
  /** Every Collection but this one. */
  targets: readonly Collection[];
  busy: boolean;
  onSelectAll: () => void;
  onClear: () => void;
  onDone: () => void;
  onCopy: (target: BatchTarget) => void;
  onMove: (target: BatchTarget) => void;
  onRemove: () => void;
}) {
  const none = count === 0;
  const [open, setOpen] = useState<string | null>(null);

  const select =
    count === loaded ? (
      <Button
        variant="ghost"
        size="sm"
        disabled={none}
        onClick={onClear}
      >
        {m.selection_clear()}
      </Button>
    ) : (
      <Button
        variant="ghost"
        size="sm"
        onClick={onSelectAll}
      >
        {m.selection_all({ count: formatCount(loaded) })}
      </Button>
    );

  // One row where there is room. On a phone the count and the way to pick more sit above, the verbs share a row.
  return (
    <div
      role="region"
      aria-label={m.selection_bar_label()}
      className="fixed inset-x-3 bottom-4 z-40 mx-auto flex w-fit max-w-full items-center gap-3 rounded-xl border bg-popover py-2 pr-2 pl-4 text-popover-foreground shadow-lg max-[720px]:bottom-[4.5rem] max-[720px]:w-auto max-[720px]:flex-col max-[720px]:items-stretch max-[720px]:gap-2 max-[720px]:px-3 max-[720px]:pt-2.5"
    >
      <div className="flex items-center gap-2 max-[720px]:pr-10">
        <p
          aria-live="polite"
          className="min-w-24 text-sm tabular-nums"
        >
          {none ? m.selection_none() : m.selection_count({ count: formatCount(count) })}
        </p>
        {select}
      </div>
      <div className="flex items-center gap-1.5 max-[720px]:[&>*]:flex-1">
        {(
          [
            { label: m.selection_copy(), icon: <LuCopy data-icon="inline-start" />, run: onCopy },
            {
              label: m.selection_move(),
              icon: <LuFolderInput data-icon="inline-start" />,
              run: onMove,
            },
          ] as const
        ).map((action) => (
          <Popover
            key={action.label}
            open={open === action.label}
            onOpenChange={(next) => {
              setOpen(next ? action.label : null);
            }}
          >
            <PopoverTrigger
              disabled={none || busy}
              render={<Button variant="outline" />}
            >
              {action.icon}
              {action.label}
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="center"
              sideOffset={10}
              aria-label={action.label}
              className="w-64 p-2.5"
            >
              <CollectionTargets
                collections={targets}
                busy={busy}
                onPick={(target) => {
                  setOpen(null);
                  action.run(target);
                }}
              />
            </PopoverContent>
          </Popover>
        ))}
        <Button
          variant="outline"
          disabled={none || busy}
          onClick={onRemove}
        >
          <LuTrash2 data-icon="inline-start" />
          {m.selection_remove()}
        </Button>
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-label={m.selection_done()}
        title={m.selection_done()}
        className="max-[720px]:absolute max-[720px]:top-1.5 max-[720px]:right-1.5"
        onClick={onDone}
      >
        <LuX />
      </Button>
    </div>
  );
}
