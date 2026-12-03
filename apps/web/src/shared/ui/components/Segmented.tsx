import { cn } from "~/shared/lib/cn";
import { ToggleGroup, ToggleGroupItem } from "~/shared/ui/primitives/toggle-group";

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
      spacing={variant === "bar" ? 0 : 1}
      value={[value]}
      onValueChange={(next) => {
        const chosen = options.find((option) => option.value === next[0]);

        if (chosen) {
          onChange(chosen.value);
        }
      }}
      className={cn(
        variant === "bar"
          ? "w-full gap-px overflow-hidden rounded-xs border bg-border"
          : "flex-wrap rounded-lg border bg-background p-0.5",
        className
      )}
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          className={
            variant === "bar"
              ? "h-auto flex-1 bg-card py-1.5 font-mono text-[11px] font-normal tracking-[0.06em] text-subtle uppercase hover:bg-card hover:text-foreground aria-pressed:bg-muted aria-pressed:text-foreground"
              : "h-auto rounded-md px-3 py-1 pointer-coarse:py-2.5 font-normal text-muted-foreground hover:bg-transparent hover:text-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary aria-pressed:hover:text-primary-foreground"
          }
        >
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
