import { LuArrowUp, LuDownload, LuHeart } from "react-icons/lu";

import { QuickButton, downloadHref } from "~/entities/post";
import { useVote } from "~/entities/post-action";
import type { PostTile, VoteValue } from "~/shared/api";
import { m } from "~/shared/i18n";

/**
 * The three glass buttons of a tile's hover overlay. The heart always works (Favorites are ours first). Like
 * needs an Account and a Source that takes votes, and says which is missing.
 */
export function QuickActions({
  post,
  sourceName,
  favorite,
  onToggleFavorite,
  canVote,
  canAct,
  vote,
}: {
  post: PostTile;
  sourceName: string;
  favorite: boolean;
  onToggleFavorite: () => void;
  /** Whether the Source takes votes at all. */
  canVote: boolean;
  /** An Account (it keeps the vote even where the Source cannot take it) or a key for a Source that takes votes. */
  canAct: boolean;
  vote: VoteValue;
}) {
  const castVote = useVote(post.id, "grid");
  const whyNoVote = canAct
    ? undefined
    : !canVote
      ? m.capability_unsupported({ source: sourceName })
      : m.vote_need_login();

  return (
    <>
      <QuickButton
        label={m.quick_favorite()}
        pressed={favorite}
        onClick={onToggleFavorite}
      >
        <LuHeart
          size={16}
          fill={favorite ? "currentColor" : "none"}
        />
      </QuickButton>
      <QuickButton
        label={m.quick_upvote()}
        pressed={whyNoVote === undefined ? vote === 1 : undefined}
        why={whyNoVote}
        onClick={() => {
          castVote.mutate(vote === 1 ? 0 : 1);
        }}
      >
        <LuArrowUp size={14} />
      </QuickButton>
      <QuickButton
        label={m.action_download()}
        href={downloadHref(post.id)}
      >
        <LuDownload />
      </QuickButton>
    </>
  );
}
