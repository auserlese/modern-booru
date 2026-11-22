import { m } from "@/shared/i18n";
import { Button } from "@/shared/ui/primitives/button";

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
    <div
      role="alert"
      className={className ?? "mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center"}
    >
      <p className="text-destructive">{describeError(error, sourceName)}</p>
      {onRetry ? (
        <Button
          variant="outline"
          onClick={onRetry}
        >
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
