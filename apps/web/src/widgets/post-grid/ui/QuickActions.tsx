import { LuArrowUp, LuBookmark, LuDownload, LuHeart } from "react-icons/lu";

import { QuickButton, downloadHref, quickButtonClass } from "~/entities/post";
import { CollectionPicker } from "~/features/collection-picker";
import { Popover, PopoverContent, PopoverTrigger } from "~/shared/ui/primitives/popover";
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
  signedIn,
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
  /** Collections belong to an Account; a visitor's button says so. */
  signedIn: boolean;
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
      {signedIn ? (
        <Popover>
          <PopoverTrigger
            aria-label={m.picker_title()}
            title={`${m.picker_title()} (C)`}
            data-collect-trigger=""
            className={quickButtonClass}
          >
            <LuBookmark size={16} />
          </PopoverTrigger>
          <PopoverContent
            align="end"
            sideOffset={6}
            aria-label={m.picker_menu_label()}
            className="w-[264px] p-3"
          >
            <CollectionPicker postId={post.id} />
          </PopoverContent>
        </Popover>
      ) : (
        <QuickButton
          label={m.picker_title()}
          why={m.picker_login()}
        >
          <LuBookmark size={16} />
        </QuickButton>
      )}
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
