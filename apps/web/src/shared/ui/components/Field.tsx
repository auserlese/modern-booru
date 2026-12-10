import { useId, useState } from "react";
import { LuEye, LuEyeOff } from "react-icons/lu";

import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import {
  Field as FieldRoot,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "~/shared/ui/primitives/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "~/shared/ui/primitives/input-group";

/**
 * A labelled input with its error or hint under it, wired for screen readers. A password gets a button that
 * reveals it, named by `revealLabels` when the default words do not fit.
 */
export function Field({
  label,
  aside,
  error,
  hint,
  type = "text",
  revealLabels,
  className,
  groupClassName,
  labelClassName,
  inputClassName,
  ...props
}: Omit<React.ComponentProps<"input">, "id" | "aria-invalid"> & {
  label: string;
  /** Sits at the right end of the label row: a link, or a note about the value. */
  aside?: React.ReactNode;
  error?: string | undefined;
  hint?: string | undefined;
  revealLabels?: { show: string; hide: string };
  groupClassName?: string;
  labelClassName?: string;
  /** For the `<input>` itself, such as `ph-no-capture` on one that takes who the person is. */
  inputClassName?: string;
}) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  const revealLabel = shown
    ? (revealLabels?.hide ?? m.auth_hide_password())
    : (revealLabels?.show ?? m.auth_show_password());

  return (
    <FieldRoot
      className={cn("gap-1.5", className)}
      data-invalid={error ? true : undefined}
    >
      <div className="flex items-baseline justify-between gap-2">
        <FieldLabel
          htmlFor={id}
          className={labelClassName}
        >
          {label}
        </FieldLabel>
        {aside}
      </div>
      <InputGroup
        size="lg"
        className={groupClassName}
      >
        <InputGroupInput
          id={id}
          type={isPassword && shown ? "text" : type}
          className={inputClassName}
          data-rr-is-password={isPassword ? "" : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          {...props}
        />
        {isPassword ? (
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-xs"
              aria-label={revealLabel}
              aria-pressed={shown}
              title={revealLabel}
              onClick={() => {
                setShown((value) => !value);
              }}
            >
              {shown ? <LuEyeOff size={16} /> : <LuEye size={16} />}
            </InputGroupButton>
          </InputGroupAddon>
        ) : null}
      </InputGroup>
      {error ? (
        <FieldError id={`${id}-error`}>{error}</FieldError>
      ) : hint ? (
        <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>
      ) : null}
    </FieldRoot>
  );
}
