import { cn } from "@/shared/lib/cn";

/** The class of a top-bar tab link: a pill, filled when its route is the current one. */
export const navPill = ({ isActive }: { isActive: boolean }) =>
  cn(
    "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
    isActive ? "bg-muted text-foreground" : "text-subtle"
  );
