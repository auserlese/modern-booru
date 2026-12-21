import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";
import {
  LuBan,
  LuBookmark,
  LuCheck,
  LuDownload,
  LuHeart,
  LuLayers,
  LuScanSearch,
  LuShare2,
  LuThumbsDown,
  LuThumbsUp,
} from "react-icons/lu";

import { useAccount } from "~/entities/account";
import { useHasCredential } from "~/entities/source";
import { SyncBadge, usePostActions, useVote } from "~/entities/post-action";
import { downloadHref, similarQuery } from "~/entities/post";
import { CollectionPicker } from "~/features/collection-picker";
import { useBlacklist } from "~/features/blacklist";
import { useFavorites } from "~/features/favorites";
import { useCapture } from "~/shared/analytics";
import type { Capability, Post, VoteValue } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { browseHref, postHref } from "~/shared/lib/routes";
import { Tip } from "~/shared/ui/components/Tip";
import { Popover, PopoverContent, PopoverTrigger } from "~/shared/ui/primitives/popover";
import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";

const toolClass = cn(
  "inline-flex size-[30px] pointer-coarse:size-9 min-w-0 shrink items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 aria-disabled:cursor-not-allowed aria-disabled:opacity-45 aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground aria-pressed:bg-primary/15 aria-pressed:text-primary data-[popup-open]:bg-primary/15 data-[popup-open]:text-primary"
);

const tipText = (label: string, why?: string) => (why ? `${label}\n${why}` : label);
const ariaText = (label: string, why?: string) => (why ? `${label}. ${why}` : label);

function Group({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 shrink gap-0.5 rounded-lg border bg-card p-0.5">{children}</div>
  );
}

/** An icon button whose label and, when it cannot act, the reason show as a tooltip. */
function Tool({
  label,
  why,
  end = false,
  pressed,
  onClick,
  onPointerEnter,
  onFocus,
  onBlocked,
  children,
}: {
  label: string;
  why?: string;
  end?: boolean;
  pressed?: boolean;
  onClick?: () => void;
  /** The reader points at or tabs to the control: a chance to start what pressing it will need. */
  onPointerEnter?: () => void;
  onFocus?: () => void;
  /** Called when a click is swallowed because `why` says the control cannot act. */
  onBlocked?: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tip
      label={tipText(label, why)}
      align={end ? "end" : "start"}
    >
      <button
        type="button"
        aria-label={ariaText(label, why)}
        aria-pressed={pressed}
        aria-disabled={why !== undefined}
        className={toolClass}
        onPointerEnter={onPointerEnter}
        onFocus={onFocus}
        onClick={() => {
          if (why === undefined) {
            onClick?.();
          } else {
            onBlocked?.();
          }
        }}
      >
        {children}
      </button>
    </Tip>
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
  ready,
}: {
  post: Post;
  supported: readonly Capability[];
  sourceName: string;
  reverseOpen: boolean;
  onToggleReverse: () => void;
  /** False while the Post is only the grid's copy: the Favorite, Vote and Collections come with the real answer. */
  ready: boolean;
}) {
  const navigate = useNavigate();
  const blacklist = useBlacklist();
  const client = useQueryClient();
  // Only read here, never asked for: the basis of a similar search costs the Source a request, so it is fetched when
  // the reader points at Find similar (or presses it), or when the Similar section below nears the screen.
  const similar = useQuery({ ...similarQuery(post.id), enabled: false });
  const [findingSimilar, setFindingSimilar] = useState(false);
  const [similarFailed, setSimilarFailed] = useState(false);
  const warmSimilar = () => {
    if (supported.includes("similar")) {
      void client.prefetchQuery(similarQuery(post.id));
    }
  };
  const [copied, setCopied] = useState(false);
  const [blacklistFailed, setBlacklistFailed] = useState(false);
  const unsupported = m.capability_unsupported({ source: sourceName });
  const artist = post.tags.find((tag) => tag.category === "artist")?.name;
  const alreadyBlacklisted =
    artist !== undefined && blacklist.rows.some((row) => row.term === artist.toLowerCase());
  const { account } = useAccount();
  const blacklistWhy =
    account === null
      ? m.action_blacklist_artist_login()
      : artist === undefined
        ? m.action_blacklist_artist_none()
        : alreadyBlacklisted
          ? m.action_blacklist_artist_done({
              artist: artist.replaceAll("_", " "),
            })
          : undefined;
  const findSimilarWhy = !supported.includes("similar")
    ? unsupported
    : similarFailed || similar.data?.basis.length === 0
      ? m.action_find_similar_none()
      : findingSimilar
        ? m.similar_loading()
        : undefined;

  const capture = useCapture();

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}${postHref(post.id, { source: post.source })}`
      );
      capture("post:link_copy", { source_id: post.source });
      setCopied(true);
      setTimeout(
        () => {
          setCopied(false);
        },
        inMilliseconds(2, TIME_UNIT.SECOND)
      );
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

  const favorites = useFavorites(ready ? [post.id] : []);
  const { actions } = usePostActions(post.id, account !== null && ready);
  const vote = useVote(post.id, "detail");
  const favorited = favorites.isFavorite(post.id);
  const current: VoteValue = actions?.vote?.value ?? 0;
  const hasKey = useHasCredential(post.source);
  // An Account keeps its vote even where the Source cannot take it (the badge says so); without one it needs a key and a Source that votes.
  const canVote = account !== null || (supported.includes("vote") && hasKey);
  const whyNoVote = canVote
    ? undefined
    : !supported.includes("vote")
      ? m.capability_unsupported({ source: sourceName })
      : m.vote_need_login();
  const cast = (value: VoteValue) => {
    vote.mutate(current === value ? 0 : value);
  };

  const guest = account === null;
  const favoriteLabel = favorited ? m.favorite_remove() : m.favorite_add();

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2 max-[420px]:gap-1.5">
        <Group>
          <Tool
            label={favoriteLabel}
            why={guest ? m.favorite_need_login() : undefined}
            pressed={guest ? undefined : favorited}
            onClick={() => void favorites.toggle(post.id)}
            onBlocked={() => {
              capture("post:action_block", {
                source_id: post.source,
                action: "favorite",
                reason: "need_login",
              });
            }}
          >
            <LuHeart fill={favorited ? "currentColor" : "none"} />
          </Tool>
          {guest ? (
            <Tool
              label={m.picker_title()}
              why={m.picker_login()}
            >
              <LuBookmark />
            </Tool>
          ) : (
            <Popover>
              <Tip label={m.picker_title()}>
                <PopoverTrigger
                  aria-label={m.picker_title()}
                  className={toolClass}
                >
                  <LuBookmark />
                </PopoverTrigger>
              </Tip>
              <PopoverContent
                align="start"
                sideOffset={8}
                aria-label={m.picker_menu_label()}
                className="w-[264px] p-3"
              >
                <CollectionPicker
                  postId={post.id}
                  ready={ready}
                />
              </PopoverContent>
            </Popover>
          )}
          {([1, -1] as const).map((value) => (
            <Tool
              key={value}
              label={value === 1 ? m.vote_up() : m.vote_down()}
              why={whyNoVote}
              pressed={canVote ? current === value : undefined}
              onClick={() => {
                cast(value);
              }}
              onBlocked={() => {
                capture("post:action_block", {
                  source_id: post.source,
                  action: "vote",
                  reason: supported.includes("vote") ? "need_login" : "unsupported_source",
                });
              }}
            >
              {value === -1 ? <LuThumbsDown /> : <LuThumbsUp />}
            </Tool>
          ))}
        </Group>
        <Group>
          <Tip label={m.action_download()}>
            <a
              href={downloadHref(post.id)}
              download
              onClick={() => {
                capture("post:download_click", { source_id: post.source });
              }}
              aria-label={m.action_download()}
              className={toolClass}
            >
              <LuDownload />
            </a>
          </Tip>
          <Tool
            label={copied ? m.action_copied() : m.action_copy_link()}
            onClick={() => void copyLink()}
          >
            {copied ? <LuCheck /> : <LuShare2 />}
          </Tool>
          <span
            role="status"
            className="sr-only"
          >
            {copied ? m.action_copied() : ""}
          </span>
        </Group>
        <Group>
          <Tool
            label={m.action_find_similar()}
            why={findSimilarWhy}
            end
            onPointerEnter={warmSimilar}
            onFocus={warmSimilar}
            onClick={() => {
              setFindingSimilar(true);
              void client
                .fetchQuery(similarQuery(post.id))
                .then((result) => {
                  if (result.basis.length === 0) {
                    setSimilarFailed(true);

                    return;
                  }

                  void navigate(
                    browseHref({
                      source: post.source,
                      q: result.basis.map((tag) => `~${tag}`).join(" "),
                    })
                  );
                })
                .catch(() => {
                  setSimilarFailed(true);
                })
                .finally(() => {
                  setFindingSimilar(false);
                });
            }}
          >
            <LuLayers />
          </Tool>
          <Tool
            label={m.action_reverse_search()}
            end
            why={supported.includes("reverse_search") ? undefined : unsupported}
            pressed={supported.includes("reverse_search") ? reverseOpen : undefined}
            onClick={onToggleReverse}
          >
            <LuScanSearch />
          </Tool>
          <Tool
            label={m.action_blacklist_artist()}
            why={blacklistWhy}
            end
            onClick={() => void blacklistArtist()}
            onBlocked={() => {
              if (guest) {
                capture("post:action_block", {
                  source_id: post.source,
                  action: "blacklist",
                  reason: "need_login",
                });
              }
            }}
          >
            <LuBan />
          </Tool>
        </Group>
      </div>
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
