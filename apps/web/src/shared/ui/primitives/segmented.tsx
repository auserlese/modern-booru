import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";

import { cn } from "@/shared/lib/cn";

export type SegmentedOption<T extends string> = { value: T; label: string };

/** One choice out of a few, shown as a row of buttons. Exactly one stays selected. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  variant = "pill",
  className,
}: {
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  label: string;
  /** `bar` is a flat strip of equal cells divided by hairlines, as in the sidebar. */
  variant?: "pill" | "bar";
  className?: string;
}) {
  return (
    <ToggleGroup
      aria-label={label}
      value={[value]}
      onValueChange={(next) => {
        const chosen = options.find((option) => option.value === next[0]);

        if (chosen) {
          onChange(chosen.value);
        }
      }}
      className={cn(
        variant === "bar"
          ? "flex gap-px overflow-hidden rounded-xs border bg-border"
          : "inline-flex flex-wrap gap-1 rounded-lg border bg-background p-0.5",
        className
      )}
    >
      {options.map((option) => (
        <Toggle
          key={option.value}
          value={option.value}
          className={
            variant === "bar"
              ? "flex-1 bg-card py-1.5 font-mono text-[11px] tracking-[0.06em] text-subtle uppercase outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[pressed]:bg-muted data-[pressed]:text-foreground"
              : "rounded-md px-3 py-1 text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[pressed]:bg-primary data-[pressed]:text-primary-foreground"
          }
        >
          {option.label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
