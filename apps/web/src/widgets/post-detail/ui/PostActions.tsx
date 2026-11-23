import { useAccount } from "@/entities/account";
import { SyncBadge, usePostActions, useVote } from "@/entities/post-action";
import { capabilityLabel, capabilityOrder } from "@/entities/source";
import { useFavorites } from "@/features/favorites";
import { HeartIcon } from "@/entities/post";
import type { Capability, Post, VoteValue } from "@/shared/api";
import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/primitives/button";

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

/** Done through our own controls above, not through a generic button. */
const HANDLED = new Set<Capability>(["favorite", "vote", "comment", "comment_read"]);

/**
 * The detail rail's toolbar: favorite heart, upvote, downvote, each with where its push to the Source stands.
 * The heart always works (Favorites are ours first). A vote needs an Account and a Source that takes votes; when
 * it cannot, the control stays and says why. The rest of the Capabilities follow, disabled until they are built.
 */
export function PostActions({
  post,
  supported,
  sourceName,
}: {
  post: Post;
  supported: readonly Capability[];
  sourceName: string;
}) {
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
        {capabilityOrder
          .filter((capability) => !HANDLED.has(capability))
          .map((capability) => {
            const enabled = supported.includes(capability);

            return (
              <li
                key={capability}
                title={enabled ? undefined : m.capability_unsupported({ source: sourceName })}
              >
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!enabled}
                >
                  {capabilityLabel[capability]()}
                </Button>
              </li>
            );
          })}
      </ul>
    </div>
  );
}
