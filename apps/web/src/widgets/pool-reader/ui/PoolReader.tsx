import { Dialog } from "@base-ui/react/dialog";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { poolPostsQuery, poolQuery, positionLabel, progressPercent, stepIndex } from "@/entities/pool";
import { BlurCover, PostImage, PostMedia } from "@/entities/post";
import { sourcesQuery } from "@/entities/source";
import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { postHref } from "@/shared/lib/routes";
import { ErrorState } from "@/shared/ui/components/ErrorState";
import { Spinner } from "@/shared/ui/components/Spinner";
import { buttonVariants, Button } from "@/shared/ui/primitives/button";
import { AppLink } from "@/shared/ui/components/app-link";

/** Posts still ahead when the next page of the Pool is asked for. */
const PREFETCH_AHEAD = 4;

/**
 * The reader of one Pool: a stage with the current Post, previous and next, a progress bar and a strip of
 * thumbnails with a counter. Arrow keys move, Escape closes (Base UI Dialog, with focus trapped), and the
 * current Post can be opened in the detail view.
 */
export function PoolReader({ poolId, onClose }: { poolId: string; onClose: () => void }) {
  const pool = useQuery(poolQuery(poolId));
  const posts = useInfiniteQuery(poolPostsQuery(poolId));
  const sources = useQuery(sourcesQuery);
  const [position, setPosition] = useState(0);
  const stripRef = useRef<HTMLOListElement>(null);
  const items = posts.data?.pages.flatMap((page) => page.items) ?? [];
  const hidden = posts.data?.pages.reduce((sum, page) => sum + page.hidden, 0) ?? 0;
  const index = Math.min(position, Math.max(items.length - 1, 0));
  const current = items[index];
  const total = posts.hasNextPage ? (pool.data?.postCount ?? items.length) : items.length;
  const sourceId = pool.data?.source ?? current?.source ?? "danbooru";
  const sourceName = sources.data?.items.find((item) => item.id === sourceId)?.name ?? sourceId;
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = posts;

  const go = (step: 1 | -1) => {
    setPosition(stepIndex(index, step, items.length));
  };

  useEffect(() => {
    if (
      hasNextPage &&
      !isFetchingNextPage &&
      !isFetchNextPageError &&
      index >= items.length - PREFETCH_AHEAD
    ) {
      void fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, index, items.length, fetchNextPage]);

  useEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

    stripRef.current
      ?.querySelector(`[data-index="${index}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "center", behavior: reduced ? "auto" : "smooth" });
  }, [index]);

  const title = pool.data?.name.replaceAll("_", " ") ?? m.pool_loading();

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/70" />
        <Dialog.Popup
          aria-label={m.pool_reader_label({ name: title })}
          data-testid="pool-reader"
          onKeyDown={(event) => {
            if (event.target instanceof HTMLInputElement || event.metaKey || event.ctrlKey) {
              return;
            }

            if (event.key === "ArrowRight") {
              event.preventDefault();
              go(1);
            } else if (event.key === "ArrowLeft") {
              event.preventDefault();
              go(-1);
            }
          }}
          className="fixed inset-0 z-50 flex flex-col bg-background outline-none"
        >
          <header className="flex items-center gap-3 border-b px-4 py-2">
            <Dialog.Title className="min-w-0 truncate text-sm font-medium">{title}</Dialog.Title>
            <span
              data-testid="pool-counter"
              className="font-mono text-xs text-muted-foreground tabular-nums"
            >
              {items.length > 0 ? positionLabel(index, total) : null}
            </span>
            <span className="ml-auto flex items-center gap-2">
              {current ? (
                <AppLink
                  to={postHref(current.id, { source: current.source })}
                  state={{ overlay: true }}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  {m.pool_open_post({ id: current.sourceId })}
                </AppLink>
              ) : null}
              <Dialog.Close
                render={
                  <Button
                    variant="outline"
                    size="sm"
                  />
                }
              >
                {m.pool_close()}
              </Dialog.Close>
            </span>
          </header>

          <div
            role="progressbar"
            aria-label={m.pool_progress()}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progressPercent(index, items.length))}
            className="h-0.5 bg-muted"
          >
            <div
              className="h-full bg-primary transition-[width] motion-reduce:transition-none"
              style={{ width: `${progressPercent(index, items.length)}%` }}
            />
          </div>

          <div className="relative flex min-h-0 flex-1 items-center justify-center p-4">
            {current ? (
              <BlurCover term={current.blacklistedBy}>
                <PostMedia
                  key={current.id}
                  post={current}
                  variant="detail"
                />
              </BlurCover>
            ) : posts.isError || pool.isError ? (
              <ErrorState
                error={posts.error ?? pool.error}
                sourceName={sourceName}
                onRetry={() => {
                  void posts.refetch();
                  void pool.refetch();
                }}
              />
            ) : posts.isPending ? (
              <Spinner label={m.pool_loading()} />
            ) : (
              <p className="text-muted-foreground">{m.pool_empty()}</p>
            )}

            {([-1, 1] as const).map((step) => (
              <button
                key={step}
                type="button"
                disabled={step === -1 ? index === 0 : index >= items.length - 1}
                aria-label={step === -1 ? m.pool_prev() : m.pool_next()}
                onClick={() => {
                  go(step);
                }}
                className={cn(
                  "absolute top-1/2 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-full border bg-background/80 text-lg outline-none backdrop-blur hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-30",
                  step === -1 ? "left-3" : "right-3"
                )}
              >
                <span aria-hidden>{step === -1 ? "‹" : "›"}</span>
              </button>
            ))}
          </div>

          {hidden > 0 ? (
            <p className="px-4 pb-1 text-xs text-muted-foreground">{m.pool_hidden({ count: hidden })}</p>
          ) : null}

          <nav aria-label={m.pool_strip_label()}>
            <ol
              ref={stripRef}
              className="flex gap-2 overflow-x-auto border-t px-4 py-3"
            >
              {items.map((post, at) => (
                <li
                  key={post.id}
                  className="shrink-0"
                >
                  <button
                    type="button"
                    aria-label={m.pool_strip_item({ n: at + 1 })}
                    data-index={at}
                    aria-current={at === index ? "true" : undefined}
                    onClick={() => {
                      setPosition(at);
                    }}
                    className="block size-16 overflow-hidden rounded-md border opacity-60 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=true]:border-primary aria-[current=true]:opacity-100"
                  >
                    <PostImage
                      alt=""
                      renditions={post.renditions.thumb}
                      placeholder={post.renditions.placeholder}
                      sizes="64px"
                      className="size-full"
                      imgClassName="size-full object-cover"
                    />
                  </button>
                </li>
              ))}
              {isFetchNextPageError ? (
                <li className="shrink-0 self-center">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void fetchNextPage()}
                  >
                    {m.pool_load_more_failed()}
                  </Button>
                </li>
              ) : null}
            </ol>
          </nav>
          <p className="sr-only">{m.pool_keys_hint()}</p>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
