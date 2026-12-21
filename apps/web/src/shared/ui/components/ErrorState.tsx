import { LuCircleAlert, LuRefreshCw } from "react-icons/lu";

import { useErrorStateView, useRetryClick } from "~/shared/analytics";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { Button } from "~/shared/ui/primitives/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
} from "~/shared/ui/primitives/empty";

import { describeError } from "./describe-error";

export function ErrorState({
  error,
  sourceName,
  onRetry,
  retryLabel = m.grid_retry(),
  message,
  className,
}: {
  error: unknown;
  sourceName: string;
  onRetry?: () => void;
  retryLabel?: string;
  /** The sentence to show instead of the one for `error`, for a failure that is not an API one. */
  message?: string;
  className?: string;
}) {
  useErrorStateView(error);
  const trackRetry = useRetryClick(error);

  return (
    <Empty
      role="alert"
      className={cn("mx-auto max-w-md py-16", className)}
    >
      <EmptyHeader className="gap-3">
        <EmptyMedia
          variant="icon"
          className="mb-0 size-9 rounded-full bg-destructive/12 text-destructive [&_svg:not([class*='size-'])]:size-[18px]"
        >
          <LuCircleAlert aria-hidden />
        </EmptyMedia>
        <EmptyDescription className="text-[14px] text-balance text-foreground">
          {message ?? describeError(error, sourceName)}
        </EmptyDescription>
      </EmptyHeader>
      {onRetry ? (
        <EmptyContent>
          <Button
            variant="outline"
            data-attr="error-retry"
            onClick={() => {
              trackRetry();
              onRetry();
            }}
            className="pointer-coarse:h-11 pointer-coarse:px-4"
          >
            <LuRefreshCw
              aria-hidden
              data-icon="inline-start"
            />
            {retryLabel}
          </Button>
        </EmptyContent>
      ) : null}
    </Empty>
  );
}
