import { LuCircleAlert, LuExternalLink, LuRefreshCw, LuX } from "react-icons/lu";

import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { describeError } from "~/shared/ui/components/describe-error";
import { Button, buttonVariants } from "~/shared/ui/primitives/button";

const coarse = "pointer-coarse:h-11 pointer-coarse:px-4";

/**
 * What the detail view shows when the Post could not be read: why, Try again, a way to the Post on its own Source,
 * and Close. It takes the sidebar's place (a bottom card on a phone), so the image the grid already had stays on
 * stage. Close is a plain button, so it works with or without the dialog around it.
 */
export function PostDetailError({
  error,
  sourceName,
  sourceUrl,
  onRetry,
  retrying = false,
  onClose,
}: {
  error: unknown;
  sourceName: string;
  /** The Post on its own Source, or null when even that is not known. */
  sourceUrl: string | null;
  onRetry: () => void;
  retrying?: boolean;
  onClose: () => void;
}) {
  return (
    <aside
      role="alert"
      data-testid="post-detail-error"
      className={cn(
        "absolute inset-x-0 bottom-0 z-20 flex flex-col gap-4 rounded-t-2xl border-t bg-background px-[18px] pt-5 pb-[calc(20px+env(safe-area-inset-bottom))] shadow-[0_-12px_40px_rgba(0,0,0,0.45)]",
        "lg:static lg:col-start-2 lg:row-start-1 lg:w-[340px] lg:justify-center lg:overflow-y-auto lg:rounded-none lg:border-t-0 lg:border-l lg:px-6 lg:pb-5 lg:shadow-none"
      )}
    >
      <div className="flex flex-col gap-3">
        <span
          aria-hidden
          className="flex size-9 items-center justify-center rounded-full bg-destructive/12 text-destructive"
        >
          <LuCircleAlert size={18} />
        </span>
        <h2 className="text-[17px] font-semibold">{m.detail_error_heading()}</h2>
        <p className="text-[14px] text-balance text-muted-foreground">
          {describeError(error, sourceName)}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <Button
          onClick={onRetry}
          disabled={retrying}
          className={coarse}
        >
          <LuRefreshCw
            aria-hidden
            data-icon="inline-start"
            className={retrying ? "animate-spin motion-reduce:animate-none" : undefined}
          />
          {m.grid_retry()}
        </Button>
        {sourceUrl ? (
          <a
            href={sourceUrl}
            target="_blank"
            rel="noreferrer noopener"
            className={cn(buttonVariants({ variant: "outline" }), coarse)}
          >
            <LuExternalLink
              aria-hidden
              data-icon="inline-start"
            />
            {m.detail_open_on_source({ source: sourceName })}
          </a>
        ) : null}
        <Button
          variant="ghost"
          onClick={onClose}
          className={coarse}
        >
          <LuX
            aria-hidden
            data-icon="inline-start"
          />
          {m.detail_close()}
        </Button>
      </div>
    </aside>
  );
}

/**
 * The same panel over a bare backdrop, for when the detail view itself fell over. Nothing of the dialog is trusted
 * here: Close is the caller's navigation, so the reader always gets back to the list.
 */
export function PostDetailCrash(props: React.ComponentProps<typeof PostDetailError>) {
  return (
    <div
      role="dialog"
      aria-modal
      aria-label={m.detail_error_heading()}
      className="fixed inset-0 z-50 flex flex-col bg-black/80 lg:grid lg:grid-cols-[minmax(0,1fr)_340px]"
    >
      <div className="relative min-h-0 flex-1 lg:contents">
        <PostDetailError {...props} />
      </div>
    </div>
  );
}
