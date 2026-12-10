import { useId, useState } from "react";
import type { FieldValues, Path, UseFormReturn } from "react-hook-form";
import { useFormState } from "react-hook-form";
import { LuEye, LuEyeOff } from "react-icons/lu";

import { m } from "~/shared/i18n";
import { Field, FieldDescription, FieldError, FieldLabel } from "~/shared/ui/primitives/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "~/shared/ui/primitives/input-group";

type ValidatedInputProps<Values extends FieldValues> = {
  form: UseFormReturn<Values>;
  name: Path<Values>;
  label: string;
  hint?: string;
  /** Sits at the right end of the label row, such as a link. */
  labelAside?: React.ReactNode;
  size?: "default" | "md" | "lg";
  beforeAddon?: React.ReactNode;
  afterAddon?: React.ReactNode;
  /** For the `<input>` itself, such as `ph-no-capture` on one that takes who the person is. */
  inputClassName?: string;
} & Omit<
  React.ComponentProps<"input">,
  | "form"
  | "size"
  | "id"
  | "name"
  | "ref"
  | "value"
  | "defaultValue"
  | "onChange"
  | "onBlur"
  | "className"
  | "style"
  | "children"
  | "aria-invalid"
  | "aria-describedby"
>;

export function ValidatedInput<Values extends FieldValues>({
  form,
  name,
  label,
  hint,
  labelAside,
  size = "lg",
  beforeAddon,
  afterAddon,
  inputClassName,
  type = "text",
  ...props
}: ValidatedInputProps<Values>) {
  const [showPassword, setShowPassword] = useState(false);

  const id = useId();
  const noteId = `${id}-note`;

  const state = useFormState({ control: form.control, name });
  const error = form.getFieldState(name, state).error?.message;

  const hasNote = !!(error ?? hint);
  const isPassword = type === "password";

  const revealPasswordLabel = showPassword ? m.auth_hide_password() : m.auth_show_password();

  return (
    <Field data-invalid={error ? true : undefined}>
      <div className="flex items-baseline justify-between gap-2">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {labelAside}
      </div>

      <InputGroup size={size}>
        {beforeAddon ? <InputGroupAddon align="inline-start">{beforeAddon}</InputGroupAddon> : null}

        <InputGroupInput
          {...props}
          id={id}
          className={inputClassName}
          data-rr-is-password={isPassword ? "" : undefined}
          type={isPassword && showPassword ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={hasNote ? noteId : undefined}
          {...form.register(name)}
        />

        {afterAddon ? <InputGroupAddon align="inline-end">{afterAddon}</InputGroupAddon> : null}

        {isPassword && !afterAddon ? (
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-xs"
              aria-label={revealPasswordLabel}
              aria-pressed={showPassword}
              title={revealPasswordLabel}
              onClick={() => setShowPassword((value) => !value)}
            >
              {showPassword ? <LuEyeOff /> : <LuEye />}
            </InputGroupButton>
          </InputGroupAddon>
        ) : null}
      </InputGroup>

      {error ? (
        <FieldError id={noteId}>{error}</FieldError>
      ) : hint ? (
        <FieldDescription id={noteId}>{hint}</FieldDescription>
      ) : null}
    </Field>
  );
}
