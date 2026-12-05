import { useMemo } from "react";

import type { SourceId } from "~/shared/api";
import { m } from "~/shared/i18n";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "~/shared/ui/primitives/combobox";
import { InputGroupAddon, InputGroupText } from "~/shared/ui/primitives/input-group";

import { SORTS, type SortId, sortOf, sortSupported } from "../model/sort";

type SortItem = { value: SortId; label: string; supported: boolean };

/** The main head's sort. It edits the `order:` term of the Query, so the choice lives in the URL. */
export function SortMenu({
  q,
  source,
  sourceLabel,
  onChoose,
}: {
  q: string;
  source: SourceId;
  sourceLabel: string;
  onChoose: (id: SortId) => void;
}) {
  const current = sortOf(q);
  const items = useMemo<SortItem[]>(
    () =>
      SORTS.map((sort) => ({
        value: sort.id,
        label: sort.label(),
        supported: sortSupported(sort, source),
      })),
    [source]
  );
  const selected = items.find((item) => item.value === current) ?? null;

  return (
    <Combobox
      items={items}
      value={selected}
      isItemEqualToValue={(item, value) => item.value === value.value}
      onValueChange={(next) => {
        if (next) {
          onChoose(next.value);
        }
      }}
    >
      <ComboboxInput
        aria-label={`${m.sort_menu_label()}: ${selected?.label ?? m.sort_custom()}`}
        triggerLabel={m.sort_menu_label()}
        placeholder={m.sort_custom()}
        readOnly
        className="h-[34px] w-[200px] **:data-[slot=input-group-control]:cursor-pointer **:data-[slot=input-group-control]:caret-transparent shrink-0 rounded-lg text-[12.5px] max-[720px]:w-auto max-[720px]:min-w-0 max-[720px]:flex-1"
      >
        <InputGroupAddon
          align="inline-start"
          className="max-[720px]:hidden"
        >
          <InputGroupText className="text-[12.5px] text-subtle">{m.sort_label()}</InputGroupText>
        </InputGroupAddon>
      </ComboboxInput>
      <ComboboxContent align="end">
        <ComboboxList>
          {(item: SortItem) => (
            <ComboboxItem
              key={item.value}
              value={item}
              disabled={!item.supported}
              title={item.supported ? undefined : m.sort_unsupported({ source: sourceLabel })}
              className="text-[13px]"
            >
              {item.label}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
