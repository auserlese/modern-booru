import { useId } from "react";
import { Controller, type FieldValues, type Path, type UseFormReturn } from "react-hook-form";

import { Checkbox } from "~/shared/ui/primitives/checkbox";
import { Field, FieldError } from "~/shared/ui/primitives/field";

type ValidatedCheckboxProps<Values extends FieldValues> = {
  form: UseFormReturn<Values>;
  name: Path<Values>;
  children: React.ReactNode;
};

export function ValidatedCheckbox<Values extends FieldValues>({
  form,
  name,
  children,
}: ValidatedCheckboxProps<Values>) {
  const id = useId();
  const noteId = `${id}-note`;

  return (
    <Controller
      control={form.control}
      name={name}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.error ? true : undefined}>
          <label
            htmlFor={id}
            className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-[1.45] text-muted-foreground group-data-[invalid=true]/field:text-destructive"
          >
            <Checkbox
              id={id}
              name={field.name}
              checked={Boolean(field.value)}
              onCheckedChange={field.onChange}
              onBlur={field.onBlur}
              aria-invalid={fieldState.error ? true : undefined}
              aria-describedby={fieldState.error ? noteId : undefined}
              className="mt-0.5 shrink-0"
            />
            <span>{children}</span>
          </label>

          {fieldState.error ? (
            <FieldError id={noteId}>{fieldState.error.message}</FieldError>
          ) : null}
        </Field>
      )}
    />
  );
}
