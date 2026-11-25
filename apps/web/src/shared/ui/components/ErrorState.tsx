import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/primitives/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader } from "@/shared/ui/primitives/empty";

import { describeError } from "./describe-error";

export function ErrorState({
  error,
  sourceName,
  onRetry,
  retryLabel = m.grid_retry(),
  className,
}: {
  error: unknown;
  sourceName: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}) {
  return (
    <Empty
      role="alert"
      className={cn("mx-auto max-w-md py-16", className)}
    >
      <EmptyHeader>
        <EmptyDescription className="text-destructive">
          {describeError(error, sourceName)}
        </EmptyDescription>
      </EmptyHeader>
      {onRetry ? (
        <EmptyContent>
          <Button
            variant="outline"
            onClick={onRetry}
          >
            {retryLabel}
          </Button>
        </EmptyContent>
      ) : null}
    </Empty>
  );
}
