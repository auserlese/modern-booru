import { useId } from "react";
import { Controller, type Control, type FieldValues, type Path } from "react-hook-form";

import { m } from "~/shared/i18n";
import { Segmented } from "~/shared/ui/components/Segmented";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "~/shared/ui/primitives/combobox";
import { Field, FieldError, FieldLabel } from "~/shared/ui/primitives/field";

import { EXPIRIES, type Expiry, expiryLabels } from "../model/expiry";

/** A labelled choice from a list that can be typed into, wired to one form field. */
export function PickField<Values extends FieldValues>({
  control,
  name,
  label,
  items,
  labelOf,
  hintOf,
  placeholder,
}: {
  control: Control<Values>;
  name: Path<Values>;
  label: string;
  items: string[];
  labelOf: (item: string) => string;
  hintOf?: (item: string) => string;
  placeholder: string;
}) {
  const id = useId();

  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field
          className="gap-1.5"
          data-invalid={fieldState.error ? true : undefined}
        >
          <FieldLabel htmlFor={id}>{label}</FieldLabel>
          <Combobox
            items={items}
            value={typeof field.value === "string" && field.value !== "" ? field.value : null}
            itemToStringLabel={labelOf}
            onValueChange={(next: string | null) => field.onChange(next ?? "")}
          >
            <ComboboxInput
              id={id}
              placeholder={placeholder}
              aria-invalid={fieldState.error ? true : undefined}
              className="h-9 w-full pointer-coarse:h-11"
            />
            <ComboboxContent>
              <ComboboxEmpty>{m.admin_pick_none()}</ComboboxEmpty>
              <ComboboxList>
                {(item: string) => (
                  <ComboboxItem
                    key={item}
                    value={item}
                    className="pointer-coarse:py-2.5"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span>{labelOf(item)}</span>
                      {hintOf ? <span className="truncate text-xs text-muted-foreground">{hintOf(item)}</span> : null}
                    </span>
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
          {fieldState.error ? <FieldError>{fieldState.error.message}</FieldError> : null}
        </Field>
      )}
    />
  );
}

/** How long a role or grant lasts, as a row of presets. */
export function ExpiryField<Values extends FieldValues>({ control, name }: { control: Control<Values>; name: Path<Values> }) {
  const labels = expiryLabels();

  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Field className="w-auto gap-1.5">
          <span className="text-sm font-medium">
            {m.admin_expiry_label()}
          </span>
          <Segmented<Expiry>
            label={m.admin_expiry_label()}
            value={EXPIRIES.find((expiry) => expiry === field.value) ?? "never"}
            options={EXPIRIES.map((value) => ({ value, label: labels[value] }))}
            onChange={field.onChange}
            className="w-fit"
          />
        </Field>
      )}
    />
  );
}
