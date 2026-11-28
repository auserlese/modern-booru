import { cn } from "~/shared/lib/cn";

export const quickButtonBase =
  "inline-flex size-7 items-center justify-center rounded-[2px] border border-white/7 bg-[rgba(8,8,10,0.55)] text-[rgba(232,230,224,0.65)] outline-none backdrop-blur-[6px] hover:text-[#e8e6e0] focus-visible:ring-2 focus-visible:ring-ring aria-pressed:text-primary aria-disabled:cursor-not-allowed aria-disabled:opacity-45";

/** The look of a glass button, for a trigger (a menu) that is not a `QuickButton` itself. */
export const quickButtonClass = cn(quickButtonBase, "pointer-events-auto");
