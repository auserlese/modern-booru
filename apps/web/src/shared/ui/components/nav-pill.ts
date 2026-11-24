import { cn } from "@/shared/lib/cn";

/** The class of a top-bar tab link: a pill, filled when its route is the current one. */
export const navPill = ({ isActive }: { isActive: boolean }) =>
  cn(
    "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
    isActive ? "bg-muted text-foreground" : "text-subtle"
  );

/** The class of a bottom tab bar link on a narrow screen: the label under nothing but itself, accent when current. */
export const tabLink = ({ isActive }: { isActive: boolean }) =>
  cn(
    "relative flex h-full flex-1 items-center justify-center gap-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset",
    isActive ? "text-foreground" : "text-subtle"
  );
