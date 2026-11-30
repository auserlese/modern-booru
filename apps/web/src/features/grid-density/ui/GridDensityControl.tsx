import { useId } from "react";
import { LuChevronDown, LuGrid2X2, LuGrid3X3 } from "react-icons/lu";

import { usePreferences } from "~/entities/account";
import { m } from "~/shared/i18n";
import { Tip } from "~/shared/ui/components/Tip";
import { Popover, PopoverContent, PopoverTrigger } from "~/shared/ui/primitives/popover";
import { Slider } from "~/shared/ui/primitives/slider";

/** The grid-density button, made to sit in the view switch's group. It opens a slider: 1 is large tiles and 10 is small ones. */
export function GridDensityControl() {
  const { preferences, update } = usePreferences();
  const density = preferences.density;
  const labelId = useId();

  return (
    <Popover modal={false}>
      <Tip label={m.settings_density_label()}>
        <PopoverTrigger
          aria-label={m.settings_density_label()}
          className="flex h-7 w-[30px] shrink-0 items-center justify-center rounded-md p-0 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 data-popup-open:bg-secondary data-popup-open:text-foreground"
        >
          <LuChevronDown size={16} />
        </PopoverTrigger>
      </Tip>
      <PopoverContent
        align="end"
        className="w-60 gap-2.5 p-3"
      >
        <div className="flex items-center justify-between">
          <span
            id={labelId}
            className="text-sm"
          >
            {m.settings_density_label()}
          </span>
          <span className="font-mono text-sm tabular-nums">{density}</span>
        </div>
        <div className="flex items-center gap-2.5 text-muted-foreground">
          <LuGrid2X2 size={14} />
          <Slider
            aria-labelledby={labelId}
            min={1}
            max={10}
            step={1}
            value={density}
            onValueChange={(next) => {
              update({ density: next });
            }}
          />
          <LuGrid3X3 size={14} />
        </div>
      </PopoverContent>
    </Popover>
  );
}
