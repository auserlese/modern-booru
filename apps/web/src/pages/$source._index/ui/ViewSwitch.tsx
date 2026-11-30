import type { ReactNode } from "react";
import { LuLayoutDashboard, LuLayoutGrid } from "react-icons/lu";

import { m } from "~/shared/i18n";
import type { GridStyle } from "~/shared/storage";
import { ToggleGroup, ToggleGroupItem } from "~/shared/ui/primitives/toggle-group";

const OPTIONS: readonly { value: GridStyle; label: () => string; icon: React.ReactNode }[] = [
  { value: "uniform", label: m.view_grid, icon: <LuLayoutGrid size={16} /> },
  { value: "masonry", label: m.view_masonry, icon: <LuLayoutDashboard size={16} /> },
];

/** Grid or masonry, two icon buttons with one pressed. `children` join the same group after a divider. */
export function ViewSwitch({
  value,
  onChange,
  children,
}: {
  value: GridStyle;
  onChange: (next: GridStyle) => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex h-[34px] shrink-0 items-center gap-0.5 rounded-lg border bg-card p-0.5">
      <ToggleGroup
        aria-label={m.view_label()}
        spacing={2}
        value={[value]}
        onValueChange={(next) => {
          const chosen = OPTIONS.find((option) => option.value === next[0]);

          if (chosen) {
            onChange(chosen.value);
          }
        }}
        className="gap-0.5"
      >
        {OPTIONS.map((option) => (
          <ToggleGroupItem
            key={option.value}
            value={option.value}
            aria-label={option.label()}
            title={option.label()}
            className="h-7 w-[30px] min-w-0 rounded-md px-0 text-muted-foreground hover:bg-transparent hover:text-foreground aria-pressed:bg-secondary aria-pressed:text-foreground"
          >
            {option.icon}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {children ? (
        <>
          <span
            aria-hidden
            className="mx-0.5 h-4 w-px bg-border"
          />
          {children}
        </>
      ) : null}
    </div>
  );
}
