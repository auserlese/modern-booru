import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { FeatureIcon, GridIcon, MasonryIcon } from "@/shared/ui/components/icons";
import type { GridStyle } from "@/shared/storage";

const OPTIONS: readonly { value: GridStyle; label: () => string; icon: React.ReactNode }[] = [
  { value: "uniform", label: m.view_grid, icon: <GridIcon size={16} /> },
  { value: "masonry", label: m.view_masonry, icon: <MasonryIcon size={16} /> },
  { value: "feature", label: m.view_feature, icon: <FeatureIcon size={16} /> },
];

/** Grid, masonry or feature: three icon buttons, one pressed. */
export function ViewSwitch({
  value,
  onChange,
}: {
  value: GridStyle;
  onChange: (next: GridStyle) => void;
}) {
  return (
    <div
      role="group"
      aria-label={m.view_label()}
      className="flex h-[34px] shrink-0 items-center gap-0.5 rounded-lg border bg-card p-0.5"
    >
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          aria-label={option.label()}
          title={option.label()}
          onClick={() => {
            onChange(option.value);
          }}
          className={cn(
            "flex h-7 w-[30px] items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
            value === option.value
              ? "bg-secondary text-foreground"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {option.icon}
        </button>
      ))}
    </div>
  );
}
