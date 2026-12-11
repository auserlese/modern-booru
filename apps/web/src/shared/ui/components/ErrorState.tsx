import { LuCircleAlert, LuRefreshCw } from "react-icons/lu";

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
      <EmptyHeader className="gap-3">
        <EmptyMedia
          variant="icon"
          className="mb-0 size-9 rounded-full bg-destructive/12 text-destructive [&_svg:not([class*='size-'])]:size-[18px]"
        >
          <LuCircleAlert aria-hidden />
        </EmptyMedia>
        <EmptyDescription className="text-[14px] text-balance text-foreground">
          {describeError(error, sourceName)}
        </EmptyDescription>
      </EmptyHeader>
      {onRetry ? (
        <EmptyContent>
          <Button
            variant="outline"
            onClick={onRetry}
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
