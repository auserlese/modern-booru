import { useState } from "react";
import { LuCheck, LuPlus } from "react-icons/lu";

import type { FollowTarget } from "~/entities/follow";
import { ApiError } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { describeError } from "~/shared/ui/components/describe-error";
import { tagCardButton } from "~/entities/tag";
import { Button } from "~/shared/ui/primitives/button";

import { type KnownFollow, useFollow } from "../model/use-follow";
import { Tip } from "~/shared/ui/components/Tip";

/**
 * Follows or unfollows a tag or a search. Visitors see it disabled, with the reason on hover. The label says what
 * is followed (a tag or a whole search) because the two are different promises.
 */
export function FollowButton({
  target,
  known,
  sourceName,
  size = "sm",
  variant = "outline",
}: {
  target: FollowTarget | null;
  /** What the page already says about the target; without it the button reads the list of Follows. */
  known?: KnownFollow;
  sourceName: string;
  size?: "sm" | "default";
  /** `ctx` is the quiet text control that sits in a section head; `card` is a button of the tag hover card's action row; `head` is the solid button of the main head. */
  variant?: "outline" | "ctx" | "card" | "head";
}) {
  const follow = useFollow(target, known);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isSearch = target?.kind === "search";
  const name = target?.q ?? "";

  if (!target) {
    return null;
  }

  const toggle = async () => {
    setBusy(true);
    setError(null);

    try {
      await follow.toggle();
    } catch (failure) {
      // Already followed from another tab: the list refresh shows it, nothing to report.
      if (!(failure instanceof ApiError && failure.body?.code === "conflict")) {
        setError(describeError(failure, sourceName));
      }
    } finally {
      setBusy(false);
    }
  };

  if (variant === "ctx" || variant === "head") {
    const disabled = !follow.available || busy || follow.isLoading;

    return (
      <span className="inline-flex flex-col items-end gap-1">
        <Tip
          align="end"
          label={
            !follow.available
              ? m.follow_login_tooltip()
              : follow.isFollowed
                ? m.follow_unfollow_hint()
                : m.follow_tag_label({ name })
          }
        >
          <button
            type="button"
            aria-pressed={follow.available ? follow.isFollowed : undefined}
            aria-disabled={disabled}
            aria-label={
              follow.isFollowed
                ? m.follow_remove_label({ name })
                : isSearch
                  ? m.follow_search_label({ query: name })
                  : m.follow_tag_label({ name })
            }
            onClick={() => {
              if (!disabled) {
                void toggle();
              }
            }}
            className={cn(
              variant === "head"
                ? "inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-lg bg-foreground px-3.5 font-sans text-[12.5px] font-semibold tracking-normal whitespace-nowrap text-background normal-case outline-none hover:brightness-90 focus-visible:ring-2 focus-visible:ring-ring/60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-pressed:border aria-pressed:bg-transparent aria-pressed:font-medium aria-pressed:text-muted-foreground aria-pressed:hover:bg-muted aria-pressed:hover:text-foreground aria-pressed:hover:brightness-100"
                : "inline-flex items-center gap-[5px] rounded-sm px-[7px] py-[3px] font-sans text-[11px] tracking-normal text-subtle normal-case outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-pressed:text-primary"
            )}
          >
            {follow.isFollowed
              ? m.follow_following()
              : isSearch
                ? m.follow_search()
                : m.follow_add()}
          </button>
        </Tip>
        {error ? (
          <span
            role="alert"
            className="text-xs text-destructive"
          >
            {error}
          </span>
        ) : null}
      </span>
    );
  }

  if (variant === "card") {
    const disabled = !follow.available || busy || follow.isLoading;

    return (
      <Tip
        align="center"
        label={
          !follow.available
            ? m.follow_login_tooltip()
            : follow.isFollowed
              ? m.follow_following()
              : m.follow_add()
        }
      >
        <Button
        variant="outline"
        size="sm"
          type="button"
          aria-pressed={follow.available ? follow.isFollowed : undefined}
          aria-disabled={disabled}
          aria-label={
            follow.isFollowed
              ? m.follow_remove_label({ name })
              : isSearch
                ? m.follow_search_label({ query: name })
                : m.follow_tag_label({ name })
          }
          onClick={() => {
            if (!disabled) {
              void toggle();
            }
          }}
          className={tagCardButton}
        >
          {follow.isFollowed ? <LuCheck /> : <LuPlus />}
        </Button>
      </Tip>
    );
  }

  if (!follow.available) {
    return (
      <span title={m.follow_login_tooltip()}>
        <Button
          variant="outline"
          size={size}
          disabled
          aria-label={
            isSearch ? m.follow_search_label({ query: name }) : m.follow_tag_label({ name })
          }
        >
          {isSearch ? m.follow_search() : m.follow_add()}
        </Button>
      </span>
    );
  }

  const label = follow.isFollowed
    ? m.follow_remove_label({ name })
    : isSearch
      ? m.follow_search_label({ query: name })
      : m.follow_tag_label({ name });

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        variant={follow.isFollowed ? "default" : "outline"}
        size={size}
        aria-pressed={follow.isFollowed}
        aria-label={label}
        title={follow.isFollowed ? m.follow_unfollow_hint() : undefined}
        disabled={busy || follow.isLoading}
        onClick={() => void toggle()}
      >
        {follow.isFollowed ? m.follow_following() : isSearch ? m.follow_search() : m.follow_add()}
      </Button>
      {error ? (
        <span
          role="alert"
          className="text-xs text-destructive"
        >
          {error}
        </span>
      ) : null}
    </span>
  );
}
