import { useId } from "react";
import { LuSlidersHorizontal } from "react-icons/lu";

import { usePreferences } from "~/entities/account";
import { m } from "~/shared/i18n";
import { Tip } from "~/shared/ui/components/Tip";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/shared/ui/primitives/popover";
import { Slider } from "~/shared/ui/primitives/slider";

/** A compact grid-density tuner that sits next to the grid-style switch. */
export function GridDensityControl() {
  const { preferences, update } = usePreferences();
  const density = preferences.density;
  const labelId = useId();

  return (
    <Popover modal={false}>
      <Tip label={m.settings_density_label()}>
        <PopoverTrigger
          aria-label={m.settings_density_label()}
          className="relative flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border bg-card p-0 text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 data-[popup-open]:bg-muted data-[popup-open]:text-foreground"
        >
          <LuSlidersHorizontal size={16} />
        </PopoverTrigger>
      </Tip>
      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={4}
        className="w-56 p-3"
      >
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span id={labelId} className="text-sm font-medium">
              {m.settings_density_label()}
            </span>
            <span className="font-mono text-sm tabular-nums text-muted-foreground">
              {density}
            </span>
          </div>
          <Slider
            aria-labelledby={labelId}
            min={1}
            max={10}
            step={1}
            value={density}
            onValueChange={(nextDensity) => {
              update({ density: nextDensity });
            }}
          />
          <p className="text-xs text-muted-foreground">
            {m.settings_density_hint()}
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}
