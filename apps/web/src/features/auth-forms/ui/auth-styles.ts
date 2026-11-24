import { cn } from "@/shared/lib/cn";

const BUTTON =
  "flex h-[42px] w-full items-center justify-center gap-2 rounded-lg text-[14px] outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-60";
const SOLID = "bg-primary font-semibold text-primary-foreground hover:enabled:brightness-110";
const GHOST =
  "border bg-transparent font-medium text-muted-foreground hover:enabled:bg-muted hover:enabled:text-foreground";

export const authButton = (variant: "solid" | "ghost" = "solid") =>
  cn(BUTTON, variant === "solid" ? SOLID : GHOST);

/** A quiet text link in the accent colour, such as the one in a label row. */
export const authLink = "text-[12.5px] text-primary hover:underline";
