import { useId, useState } from "react";

import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { Input } from "@/shared/ui/primitives/input";

/** A labelled input with its error under it, wired for screen readers. */
export function Field({
  label,
  error,
  hint,
  type = "text",
  className,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "id" | "aria-invalid"> & {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
}) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label
        htmlFor={id}
        className="text-sm font-medium"
      >
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          type={isPassword && shown ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={isPassword ? "pr-16" : undefined}
          {...props}
        />
        {isPassword ? (
          <button
            type="button"
            onClick={() => {
              setShown((value) => !value);
            }}
            aria-pressed={shown}
            className="absolute inset-y-0 right-0 rounded-r-lg px-3 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {shown ? m.auth_hide_password() : m.auth_show_password()}
          </button>
        ) : null}
      </div>
      {error ? (
        <p
          id={`${id}-error`}
          className="text-xs text-destructive"
        >
          {error}
        </p>
      ) : hint ? (
        <p
          id={`${id}-hint`}
          className="text-xs text-muted-foreground"
        >
          {hint}
        </p>
      ) : null}
    </div>
  );
}
