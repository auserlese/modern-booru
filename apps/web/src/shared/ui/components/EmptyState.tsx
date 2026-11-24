import { cn } from "@/shared/lib/cn";

/** `compact` fits a narrow rail: less padding, a smaller title, and the body is optional. */
export function EmptyState({
  title,
  body,
  compact = false,
}: {
  title: string;
  body?: string;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "mx-auto flex flex-col items-center text-center",
        compact ? "gap-1 py-5" : "max-w-md gap-2 py-16"
      )}
    >
      <p className={cn("font-medium", compact ? "text-sm" : "text-base")}>{title}</p>
      {body ? <p className="text-muted-foreground">{body}</p> : null}
    </div>
  );
}
