import type { ReactElement, ReactNode } from "react";

import { Tooltip, TooltipContent, TooltipTrigger } from "~/shared/ui/primitives/tooltip";

/**
 * Names a control with a tooltip on hover and keyboard focus. The child keeps its own element, so it works on a
 * button, a link, or a control that is only `aria-disabled` and says why. A newline in `label` breaks the line, and
 * without a `label` the child is returned as it is.
 */
export function Tip({
  label,
  side = "bottom",
  align = "start",
  children,
}: {
  label: ReactNode;
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  children: ReactElement;
}) {
  if (label === undefined || label === null || label === false || label === "") {
    return children;
  }

  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent
        side={side}
        align={align}
        sideOffset={8}
        className="max-w-64 text-left whitespace-pre-line"
      >
        {label}
      </TooltipContent>
    </Tooltip>
  );
}
