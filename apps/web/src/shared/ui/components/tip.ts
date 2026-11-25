/**
 * A tooltip drawn by CSS from the element's `data-tip` (a newline breaks the line), so it also shows on a control
 * that is only aria-disabled and says why. Shown after a short hover or on keyboard focus. Anchored at the control's
 * left edge; `tipEnd` and `tipCenter` re-anchor it.
 */
export const tip =
  "relative after:pointer-events-none after:absolute after:top-[calc(100%+8px)] after:left-0 after:z-30 after:w-max after:max-w-64 after:rounded-md after:border after:border-border-strong after:bg-secondary after:px-2 after:py-1.5 after:text-left after:font-sans after:text-[11.5px] after:font-normal after:tracking-normal after:whitespace-pre-line after:text-foreground after:normal-case after:opacity-0 after:transition-opacity after:content-[attr(data-tip)] hover:after:opacity-100 hover:after:delay-[250ms] focus-visible:after:opacity-100";

export const tipEnd = "after:right-0 after:left-auto";
export const tipCenter = "after:left-1/2 after:-translate-x-1/2";

/** Opens the tooltip above the control instead of below it, for controls at the foot of a surface. */
export const tipAbove = "after:top-auto after:bottom-[calc(100%+8px)]";
