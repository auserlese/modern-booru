import { cn } from "@/shared/lib/cn";

import { hueOf } from "../model/hue";

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-black/80 select-none",
        className
      )}
      style={{ backgroundColor: `oklch(0.78 0.11 ${hueOf(name)})` }}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
