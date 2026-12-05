import { useState } from "react";
import { LuPlus, LuSearch } from "react-icons/lu";

import type { Collection } from "~/shared/api";
import { m } from "~/shared/i18n";
import { formatCount } from "~/shared/lib/format";
import { NAME_MAX, useNameForm } from "~/shared/lib/name-form";
import { InputWithAction } from "~/shared/ui/components/InputWithAction";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/shared/ui/primitives/input-group";

/** Past this many Collections the list gets a filter box. */
const FILTER_AFTER = 6;

const collectionName = (collection: Collection) =>
  collection.kind === "favorites" ? m.collection_favorites() : collection.name;

/**
 * Where to put Posts: the Collections to choose from, newest activity first, and a box that makes a new one and
 * picks it. The caller says what picking does (move, copy) and which Collection to leave out.
 */
export function CollectionTargets({
  collections,
  onPick,
  busy = false,
}: {
  collections: readonly Collection[];
  onPick: (target: { id: string } | { name: string }) => void;
  busy?: boolean;
}) {
  const [filter, setFilter] = useState("");
  const { register, handleSubmit, reset, formState } = useNameForm();
  const needle = filter.trim().toLowerCase();
  const shown = needle
    ? collections.filter((collection) => collectionName(collection).toLowerCase().includes(needle))
    : collections;

  return (
    <div className="flex flex-col gap-2">
      {collections.length > FILTER_AFTER ? (
        <InputGroup size="md">
          <InputGroupAddon align="inline-start">
            <LuSearch size={14} />
          </InputGroupAddon>
          <InputGroupInput
            aria-label={m.targets_filter_label()}
            placeholder={m.targets_filter_placeholder()}
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value);
            }}
          />
        </InputGroup>
      ) : null}
      <ul
        aria-label={m.targets_label()}
        className="-mx-1 flex max-h-56 flex-col overflow-y-auto overscroll-contain px-1"
      >
        {shown.map((collection) => (
          <li key={collection.id}>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                onPick({ id: collection.id });
              }}
              className="flex min-h-9 w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 pointer-coarse:min-h-11"
            >
              <span className="min-w-0 flex-1 truncate">{collectionName(collection)}</span>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {formatCount(collection.itemCount)}
              </span>
            </button>
          </li>
        ))}
        {shown.length === 0 ? (
          <li className="px-2 py-2 text-sm text-muted-foreground">{m.targets_none()}</li>
        ) : null}
      </ul>
      <form
        className="flex items-center gap-2 border-t pt-2"
        onSubmit={(event) => {
          void handleSubmit(({ name }) => {
            onPick({ name });
            reset();
          })(event);
        }}
      >
        <LuPlus
          size={14}
          aria-hidden
          className="shrink-0 text-muted-foreground"
        />
        <InputWithAction
          label={m.picker_new_label()}
          action={m.targets_create()}
          actionDisabled={!formState.isValid || busy}
          maxLength={NAME_MAX}
          placeholder={m.picker_new_placeholder()}
          {...register("name")}
        />
      </form>
    </div>
  );
}
