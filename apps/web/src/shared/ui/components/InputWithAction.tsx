import { useId } from "react";

import { cn } from "@/shared/lib/cn";
import { FieldLabel } from "@/shared/ui/primitives/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/shared/ui/primitives/input-group";

/**
 * A single input with its submit button inside the same box, for the small forms that name or rename something.
 * The label is read out but not shown, since the placeholder and the button say what it is for.
 */
export function InputWithAction({
  label,
  action,
  actionDisabled = false,
  invalid = false,
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "id" | "aria-invalid"> & {
  label: string;
  action: string;
  actionDisabled?: boolean;
  invalid?: boolean;
}) {
  const id = useId();

  return (
    <div className={cn("flex-1", className)}>
      <FieldLabel
        htmlFor={id}
        className="sr-only"
      >
        {label}
      </FieldLabel>
      <InputGroup className="h-9">
        <InputGroupInput
          id={id}
          aria-invalid={invalid ? true : undefined}
          {...props}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            type="submit"
            variant="secondary"
            size="xs"
            disabled={actionDisabled}
          >
            {action}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </div>
  );
}
