import { cn } from "~/shared/lib/cn";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "~/shared/ui/primitives/empty";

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
    <Empty className={cn("mx-auto", compact ? "gap-1 p-0 py-5" : "max-w-md py-16")}>
      <EmptyHeader className={compact ? "gap-1" : undefined}>
        <EmptyTitle className={compact ? "text-sm" : "text-base"}>{title}</EmptyTitle>
        {body ? <EmptyDescription>{body}</EmptyDescription> : null}
      </EmptyHeader>
    </Empty>
  );
}
