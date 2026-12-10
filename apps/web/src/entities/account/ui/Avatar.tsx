import { cn } from "~/shared/lib/cn";
import { Avatar as AvatarRoot, AvatarFallback } from "~/shared/ui/primitives/avatar";

import { hueOf } from "../model/hue";

/** The Account's initial on a colour taken from its name, so the same name is always the same colour. */
export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <AvatarRoot
      aria-hidden
      className={cn("ph-no-capture after:hidden", className)}
    >
      <AvatarFallback
        className="font-semibold text-black/80"
        style={{ backgroundColor: `oklch(0.78 0.11 ${hueOf(name)})` }}
      >
        {name.slice(0, 1).toUpperCase()}
      </AvatarFallback>
    </AvatarRoot>
  );
}
