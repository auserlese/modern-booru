import { Controller, type UseFormReturn } from "react-hook-form";

import { Segmented } from "~/shared/ui/components/Segmented";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "~/shared/ui/primitives/combobox";
import { InputGroup, InputGroupInput } from "~/shared/ui/primitives/input-group";
import { Switch } from "~/shared/ui/primitives/switch";

import type { SettingView } from "../model/setting-view";
import type { SettingsValues } from "../model/settings-form";

/** The input a setting's schema calls for: a switch, a number, text, or a choice. */
export function SettingControl({
  setting,
  index,
  form,
  inputId,
  labelId,
  describedBy,
  invalid,
  disabled,
}: {
  setting: SettingView;
  index: number;
  form: UseFormReturn<SettingsValues>;
  inputId: string;
  labelId: string;
  describedBy: string | undefined;
  invalid: boolean;
  disabled: boolean;
}) {
  const { control } = setting;

  return (
    <Controller
      control={form.control}
      name={`items.${index}.value`}
      render={({ field }) => {
        switch (control.kind) {
          case "boolean":
            return (
              <Switch
                id={inputId}
                aria-labelledby={labelId}
                aria-describedby={describedBy}
                checked={field.value === true}
                disabled={disabled}
                onCheckedChange={field.onChange}
              />
            );
          case "number":
            return (
              <InputGroup
                size="md"
                className="w-40"
              >
                <InputGroupInput
                  id={inputId}
                  ref={field.ref}
                  type="number"
                  inputMode="decimal"
                  disabled={disabled}
                  aria-labelledby={labelId}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  className="text-right tabular-nums"
                  value={typeof field.value === "number" && !Number.isNaN(field.value) ? field.value : ""}
                  onBlur={field.onBlur}
                  onChange={(event) => field.onChange(event.target.valueAsNumber)}
                />
              </InputGroup>
            );
          case "choice": {
            const current = typeof field.value === "string" ? field.value : (control.options[0] ?? "");

            return control.options.length <= 4 ? (
              <Segmented
                label={setting.label}
                value={current}
                options={control.options.map((option) => ({ value: option, label: option }))}
                onChange={field.onChange}
                className={disabled ? "pointer-events-none opacity-50" : undefined}
              />
            ) : (
              <Combobox
                items={control.options}
                value={current}
                onValueChange={(next: string | null) => {
                  if (next !== null) {
                    field.onChange(next);
                  }
                }}
                disabled={disabled}
              >
                <ComboboxInput
                  id={inputId}
                  aria-labelledby={labelId}
                  className="w-56"
                />
                <ComboboxContent>
                  <ComboboxList>
                    {(option: string) => (
                      <ComboboxItem
                        key={option}
                        value={option}
                      >
                        {option}
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
            );
          }
          default:
            return (
              <InputGroup
                size="md"
                className="w-full sm:w-80"
              >
                <InputGroupInput
                  id={inputId}
                  ref={field.ref}
                  disabled={disabled}
                  aria-labelledby={labelId}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  value={typeof field.value === "string" ? field.value : ""}
                  onBlur={field.onBlur}
                  onChange={(event) => field.onChange(event.target.value)}
                />
              </InputGroup>
            );
        }
      }}
    />
  );
}
