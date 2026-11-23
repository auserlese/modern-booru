import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router";

import { useAccount } from "@/entities/account";
import { SyncBadge, usePostActions, useVote } from "@/entities/post-action";
import { HeartIcon, downloadHref, similarQuery } from "@/entities/post";
import { useBlacklist } from "@/features/blacklist";
import { useFavorites } from "@/features/favorites";
import type { Capability, Post, VoteValue } from "@/shared/api";
import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { browseHref, poolsHref, postHref } from "@/shared/lib/routes";
import { Button, buttonVariants } from "@/shared/ui/primitives/button";

function ArrowIcon({ down }: { down: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("size-4", down && "rotate-180")}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  );
}

/**
 * The detail rail's toolbar: favorite heart, upvote, downvote, each with where its push to the Source stands.
 * The heart always works (Favorites are ours first). A vote needs an Account and a Source that takes votes; when
 * it cannot, the control stays and says why. The rest of the Capabilities follow, disabled until they are built.
 */
export function PostActions({
  post,
  supported,
  sourceName,
  reverseOpen,
  onToggleReverse,
}: {
  post: Post;
  supported: readonly Capability[];
  sourceName: string;
  reverseOpen: boolean;
  onToggleReverse: () => void;
}) {
  const navigate = useNavigate();
  const blacklist = useBlacklist();
  const similar = useQuery({ ...similarQuery(post.id), enabled: supported.includes("similar") });
  const [copied, setCopied] = useState(false);
  const [blacklistFailed, setBlacklistFailed] = useState(false);
  const unsupported = m.capability_unsupported({ source: sourceName });
  const artist = post.tags.find((tag) => tag.category === "artist")?.name;
  const alreadyBlacklisted =
    artist !== undefined && blacklist.rows.some((row) => row.term === artist.toLowerCase());
  const blacklistWhy =
    artist === undefined
      ? m.action_blacklist_artist_none()
      : alreadyBlacklisted
        ? m.action_blacklist_artist_done({ artist: artist.replaceAll("_", " ") })
        : undefined;
  const findSimilarWhy = !supported.includes("similar")
    ? unsupported
    : (similar.data?.basis.length ?? 0) === 0
      ? similar.isPending
        ? m.similar_loading()
        : m.action_find_similar_none()
      : undefined;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}${postHref(post.id, { source: post.source })}`
      );
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      setCopied(false);
    }
  };

  const blacklistArtist = async () => {
    if (artist === undefined) {
      return;
    }

    setBlacklistFailed(false);

    try {
      await blacklist.add(artist, post.source);
    } catch {
      setBlacklistFailed(true);
    }
  };

  const { account } = useAccount();
  const favorites = useFavorites([post.id]);
  const { actions } = usePostActions(post.id, account !== null);
  const vote = useVote(post.id);
  const favorited = favorites.isFavorite(post.id);
  const current: VoteValue = actions?.vote?.value ?? 0;
  const canVote = supported.includes("vote") && account !== null;
  const whyNoVote = !supported.includes("vote")
    ? m.capability_unsupported({ source: sourceName })
    : account === null
      ? m.vote_need_login()
      : undefined;
  const cast = (value: VoteValue) => {
    vote.mutate(current === value ? 0 : value);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          aria-pressed={favorited}
          className="gap-1.5 aria-pressed:border-primary aria-pressed:text-primary"
          onClick={() => void favorites.toggle(post.id).catch(() => undefined)}
        >
          <HeartIcon filled={favorited} />
          {favorited ? m.favorite_remove() : m.favorite_add()}
        </Button>
        {([1, -1] as const).map((value) => (
          <span
            key={value}
            title={whyNoVote}
          >
            <Button
              variant="outline"
              size="sm"
              disabled={!canVote}
              aria-pressed={current === value}
              className="gap-1.5 aria-pressed:border-primary aria-pressed:text-primary"
              onClick={() => {
                cast(value);
              }}
            >
              <ArrowIcon down={value === -1} />
              {value === 1 ? m.vote_up() : m.vote_down()}
            </Button>
          </span>
        ))}
      </div>
      <div className="flex flex-col gap-1">
        {favorited || actions?.favorite ? (
          <SyncBadge
            sync={actions?.favorite?.sync}
            source={sourceName}
            postId={post.id}
            label={m.capability_favorite()}
          />
        ) : null}
        <SyncBadge
          sync={actions?.vote?.sync}
          source={sourceName}
          postId={post.id}
          label={m.capability_vote()}
        />
        {vote.isError ? (
          <p
            role="alert"
            className="text-xs text-destructive"
          >
            {m.vote_failed()}
          </p>
        ) : null}
      </div>
      <ul className="flex flex-wrap gap-2">
        <li>
          <a
            href={downloadHref(post.id)}
            download
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {m.action_download()}
          </a>
        </li>
        <li>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void copyLink()}
          >
            {copied ? m.action_copied() : m.action_copy_link()}
          </Button>
          <span
            role="status"
            className="sr-only"
          >
            {copied ? m.action_copied() : ""}
          </span>
        </li>
        <li title={findSimilarWhy}>
          <Button
            variant="outline"
            size="sm"
            disabled={findSimilarWhy !== undefined}
            onClick={() => {
              void navigate(
                browseHref({
                  source: post.source,
                  q: (similar.data?.basis ?? []).map((tag) => `~${tag}`).join(" "),
                })
              );
            }}
          >
            {m.action_find_similar()}
          </Button>
        </li>
        <li title={supported.includes("reverse_search") ? undefined : unsupported}>
          <Button
            variant="outline"
            size="sm"
            disabled={!supported.includes("reverse_search")}
            aria-pressed={reverseOpen}
            className="aria-pressed:border-primary aria-pressed:text-primary"
            onClick={onToggleReverse}
          >
            {m.action_reverse_search()}
          </Button>
        </li>
        <li title={blacklistWhy}>
          <Button
            variant="outline"
            size="sm"
            disabled={blacklistWhy !== undefined}
            onClick={() => void blacklistArtist()}
          >
            {m.action_blacklist_artist()}
          </Button>
        </li>
        <li title={supported.includes("pools") ? undefined : unsupported}>
          {supported.includes("pools") ? (
            <Link
              to={poolsHref(post.source)}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              {m.action_browse_pools()}
            </Link>
          ) : (
            <Button
              variant="outline"
              size="sm"
              disabled
            >
              {m.action_browse_pools()}
            </Button>
          )}
        </li>
      </ul>
      {blacklistFailed ? (
        <p
          role="alert"
          className="text-xs text-destructive"
        >
          {m.action_blacklist_artist_failed()}
        </p>
      ) : null}
    </div>
  );
}
